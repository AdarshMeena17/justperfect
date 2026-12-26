import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { clearLine, cursorTo } from 'node:readline';
import { Writable } from 'node:stream';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Admin, connect, loadCatalog } from '../server/db.js';

if (fs.existsSync('.env.local')) process.loadEnvFile('.env.local');
let masked = false;
const output = new Writable({ write(chunk, enc, next) { if (!masked) process.stdout.write(chunk); next(); } });
const rl = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
const cancellation = new AbortController();
rl.on('SIGINT', () => cancellation.abort());
rl.on('close', () => cancellation.abort());
const question = prompt => rl.question(prompt, { signal: cancellation.signal });

async function passwordQuestion(prompt) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Run admin setup in an interactive terminal to enter a password.');
  }
  masked = true;
  process.stdout.write(prompt);
  const renderMask = (_character, key) => {
    if (key?.name === 'return' || key?.name === 'enter') return;
    clearLine(process.stdout, 0);
    cursorTo(process.stdout, 0);
    const length = [...rl.line].length;
    const space = Math.max(1, (process.stdout.columns || 80) - prompt.length - 1);
    const mask = '*'.repeat(Math.min(length, space));
    process.stdout.write(prompt + mask);
  };
  process.stdin.on('keypress', renderMask);
  try {
    return await question('');
  } finally {
    process.stdin.off('keypress', renderMask);
    masked = false;
    process.stdout.write('\n');
  }
}
try {
  if (!process.env.MONGODB_URI) throw new Error('Add MONGODB_URI to .env.local first.');
  if (!process.env.JWT_SECRET) {
    const previous = fs.existsSync('.env.local') ? fs.readFileSync('.env.local','utf8') : '';
    const line = 'JWT_SECRET=' + randomBytes(48).toString('base64url');
    const empty = /^JWT_SECRET=[ \t]*\r?$/m;
    if (!empty.test(previous) && /^JWT_SECRET=/m.test(previous)) throw new Error('Check JWT_SECRET in .env.local.');
    fs.writeFileSync('.env.local', empty.test(previous) ? previous.replace(empty, line) : previous + '\n' + line + '\n', { mode: 0o600 });
    console.log('Generated a session secret in .env.local. Keep it private.');
  } else if (process.env.JWT_SECRET.length < 32) throw new Error('Use a random session secret of at least 32 characters.');
  const email = (await question('Admin email > ')).trim().toLowerCase();
  if (!z.string().email().max(254).safeParse(email).success) throw new Error('Enter a valid email.');
  await connect();
  if (await Admin.exists({ email }) && await question('Type RESET to replace this password and revoke all sessions > ') !== 'RESET')
    throw new Error('Cancelled.');
  let password;
  while (true) {
    password = await passwordQuestion('New password (12+ characters) > ');
    if (password.trim().length < 12 || bcrypt.truncates(password)) {
      console.log('Use at least 12 characters and no more than 72 bytes. Try again.');
      continue;
    }
    const repeat = await passwordQuestion('Repeat password > ');
    if (password === repeat) break;
    console.log('Passwords do not match. Try again.');
  }
  await Admin.updateOne({ email }, { $set: { hash: await bcrypt.hash(password, 12), sessions: [] } }, { upsert: true });
  const catalog = await loadCatalog();
  console.log('Admin ready. ' + catalog.videos.length + ' videos in your catalog. Run npm run dev and open /admin.');
} catch (e) {
  console.error(e.name === 'AbortError' ? 'Setup cancelled.' : e.constructor === Error ? e.message : 'Setup failed. Check your MongoDB URI, database user and network access.');
  process.exitCode = 1;
} finally { rl.close(); await mongoose.disconnect(); }
