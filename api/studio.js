import { z } from 'zod';
import { Enquiry, connect, loadCatalog, original, published } from '../server/db.js';
import { ApiError, check, login, logout, authenticate, checkWrite, throttle, configured } from '../server/auth.js';
import { editCatalog } from '../server/catalog.js';
import { hasCloud, signUpload } from '../server/uploads.js';
import { extras, fieldLimits, stages, validate } from '../src/lib/booking.js';

const enquiryShape = z.object(Object.fromEntries(Object.entries(fieldLimits)
  .map(([key, limit]) => [key, z.string().trim().max(limit)]))).strict();
const form = z.object({ consent: z.literal(true), fields: enquiryShape }).strict();
const maxBytes = 16384;
async function parseBody(req) {
  check(Number(req.headers['content-length'] || 0) <= maxBytes, 'Request is too large.', 413);
  let value;
  try {
    value = req.body;
    if (value === undefined) {
      const parts = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        check(length <= maxBytes, 'Request is too large.', 413);
        parts.push(chunk);
      }
      value = Buffer.concat(parts).toString('utf8');
    }
    if (typeof value === 'string' || Buffer.isBuffer(value)) value = JSON.parse(String(value));
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(400, 'Invalid data.');
  }
  check(value && typeof value === 'object' && !Array.isArray(value), 'Expected form data.');
  check(Buffer.byteLength(JSON.stringify(value)) <= maxBytes, 'Request is too large.', 413);
  return value;
}
async function inbox(page = 0) {
  const [items, total, fresh] = await Promise.all([
    Enquiry.find().sort({ createdAt: -1, _id: -1 }).skip(page * 25).limit(25).lean(),
    Enquiry.countDocuments(), Enquiry.countDocuments({ status: 'New' }),
  ]);
  return { items, total, fresh, page };
}
async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const action = url.searchParams.get('action');
  const read = ['public', 'dashboard', 'inbox'].includes(action);
  check(req.method === (read ? 'GET' : 'POST'), 'Method not allowed.', 405);
  if (!read) checkWrite(req);
  if (!configured() && action === 'public' && !process.env.MONGODB_URI) return published(original(), false);
  check(configured(), 'Studio setup is incomplete. Configure MongoDB and the session secret.', 503);
  await connect();
  if (action === 'public') return published(await loadCatalog());
  const body = read ? null : await parseBody(req);
  if (action === 'login') { await login(req, res, body); return { ok: true }; }
  if (action === 'logout') { await logout(req, res); return { ok: true }; }
  if (action === 'enquire') {
    await throttle(req, 'enquiry', 6);
    const { fields } = form.parse(body);
    const { categories } = published(await loadCatalog());
    const errors = validate(fields, [...categories, ...extras]);
    check(!Object.keys(errors).length, Object.values(errors)[0]);
    await Enquiry.create(fields);
    return { ok: true };
  }
  const admin = await authenticate(req);
  if (action === 'dashboard') {
    const [catalog, messages] = await Promise.all([loadCatalog(), inbox()]);
    return { email: admin.email, expires: admin.expires, catalog, messages, uploads: hasCloud() };
  }
  if (action === 'inbox') return inbox(z.coerce.number().int().min(0).max(10000).parse(url.searchParams.get('page')));
  if (action === 'sign') {
    await throttle(req, 'upload', 80);
    return signUpload(body.kind);
  }
  if (action === 'stage' || action === 'erase') {
    const key = z.string().uuid().parse(body.id);
    if (action === 'stage') {
      const status = z.enum(stages).parse(body.status);
      check((await Enquiry.updateOne({ _id: key }, { $set: { status } })).matchedCount, 'Enquiry not found.', 404);
    } else {
      check((await Enquiry.deleteOne({ _id: key })).deletedCount, 'Enquiry not found.', 404);
    }
    return { ok: true };
  }
  return { catalog: await editCatalog(action, body) };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const response = await handle(req, res);
    res.statusCode = 200;
    res.end(JSON.stringify(response));
  } catch (e) {
    const known = e instanceof ApiError;
    res.statusCode = known ? e.status : e instanceof z.ZodError ? 400 : 503;
    const field = e instanceof z.ZodError ? e.issues[0]?.path.join(' / ') : '';
    if (res.statusCode === 503 && !known) console.error('Studio API unavailable', e.name);
    res.end(JSON.stringify({ error: known ? e.message : res.statusCode === 400 ?
      'Check the submitted fields' + (field ? ' (' + field + ')' : '') + '.' :
      'Studio is temporarily unavailable. Please try again.' }));
  }
}
