// Disposable local preview. No Atlas, cloud credentials or public demo mode.
import { randomBytes } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { createServer } from 'vite';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { Admin, connect } from '../server/db.js';
process.env.NODE_ENV = 'development';
if (process.env.VERCEL) throw new Error('Only available on your own machine.');
const db = await MongoMemoryServer.create({ binary: { version: '7.0.24' }, instance: { ip: '127.0.0.1', args: process.platform === 'win32' ? [] : ['--nounixsocket'] } });
const email = 'preview@justperfect.test';
const password = randomBytes(12).toString('base64url');
Object.assign(process.env, { MONGODB_URI: db.getUri('demo'), JWT_SECRET: randomBytes(48).toString('hex'),
  CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '', CLOUDINARY_CLOUD_NAME: '' });
await connect();
await Admin.create({ email, hash: await bcrypt.hash(password, 12) });
const vite = await createServer({ server: { host: '127.0.0.1', port: 5190 }, clearScreen: false });
await vite.listen();
console.log('\nLocal preview only. All edits disappear when you stop the server.\n' +
  vite.resolvedUrls.local[0] + 'admin\nEmail  ' + email + '\nPassword  ' + password + '\n');
async function stop() { await vite.close(); await mongoose.disconnect(); await db.stop(); process.exit(0); }
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
