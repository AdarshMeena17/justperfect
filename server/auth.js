import { randomUUID, createHmac } from 'node:crypto';
import { parse, serialize } from 'cookie';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Admin, Limit } from './db.js';

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function check(ok, message, status = 400) {
  if (!ok) throw new ApiError(status, message);
}
const secure = req => !req.localPreview;
const cookieName = req => secure(req) ? '__Host-jp-session' : 'jp-session';
const age = 8 * 3600;
const options = { audience: 'studio', issuer: 'justperfect' };
const secret = () => process.env.JWT_SECRET;
export const configured = () => Boolean(process.env.MONGODB_URI && secret()?.length >= 32);

export function checkWrite(req) {
  const h = req.headers;
  check(h['x-jp-request'] === 'studio' && h['content-type']?.split(';')[0].trim() === 'application/json',
    'Use the website to submit this request.', 403);
  let origin;
  try { origin = new URL(h.origin); } catch { /* reject untrusted origin */ }
  check(origin && origin.host === h.host && origin.protocol === (secure(req) ? 'https:' : 'http:'),
    'Request origin is not allowed.', 403);
}

// Shared fixed windows work across multiple serverless instances.
export async function throttle(req, kind, maximum, seconds = 600) {
  const address = process.env.VERCEL ? (req.headers['x-vercel-forwarded-for'] || req.headers['x-real-ip']) :
    req.socket?.remoteAddress;
  const bucket = Math.floor(Date.now() / (seconds * 1000));
  const key = createHmac('sha256', secret()).update(String(address || 'unknown')).digest('hex');
  const entry = await Limit.findOneAndUpdate({ _id: [kind, key, bucket].join('/') },
    { $inc: { count: 1 }, $setOnInsert: { expires: new Date((bucket + 2) * seconds * 1000) } },
    { upsert: true, returnDocument: 'after' }).lean();
  check(entry.count <= maximum, 'Too many attempts. Please try again later.', 429);
}

function cookie(req, res, token) {
  res.setHeader('Set-Cookie', serialize(cookieName(req), token,
    { path: '/', maxAge: token ? age : 0, secure: secure(req), httpOnly: true, sameSite: 'strict' }));
}
const credentials = z.object({ email: z.string().trim().email().max(254).toLowerCase(), password: z.string().min(1).max(128) }).strict();
// Match the cost of account verification even for an unknown address.
const dummy = '$2b$12$Ku5dVv8o8MPGlv8vQYpTKOGpGL4ueiiF.1rUtMTmttGezam2KNRiq';
export async function login(req, res, body) {
  await throttle(req, 'login', 10);
  const { email, password } = credentials.parse(body);
  const account = await Admin.findOne({ email }).lean();
  const pass = await bcrypt.compare(password, account?.hash || dummy);
  check(account && pass && !bcrypt.truncates(password), 'Email or password is incorrect.', 401);
  const jti = randomUUID();
  const updated = await Admin.updateOne({ _id: account._id, hash: account.hash },
    { $push: { sessions: { $each: [jti], $slice: -5 } } });
  check(updated.matchedCount, 'Please sign in again.', 401);
  const token = jwt.sign({}, secret(), { ...options, subject: String(account._id), jwtid: jti, expiresIn: age, algorithm: 'HS256' });
  cookie(req, res, token);
}
export async function authenticate(req) {
  const raw = parse(req.headers.cookie || '')[cookieName(req)];
  let token;
  try { token = jwt.verify(raw, secret(), { ...options, algorithms: ['HS256'] }); }
  catch { throw new ApiError(401, 'Sign in to continue.'); }
  const admin = await Admin.findOne({ _id: token.sub, sessions: token.jti }).select('email').lean();
  check(admin, 'This session has ended. Please sign in.', 401);
  return { email: admin.email, id: admin._id, session: token.jti, expires: token.exp * 1000 };
}
export async function logout(req, res) {
  cookie(req, res, '');
  try {
    const user = await authenticate(req);
    await Admin.updateOne({ _id: user.id }, { $pull: { sessions: user.session } });
  } catch (e) { if (e.status !== 401) throw e; }
}
