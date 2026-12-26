import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { Catalog, loadCatalog } from './db.js';
import { asset } from './uploads.js';
import { check } from './auth.js';
import { extras } from '../src/lib/booking.js';

const label = (max) => z.string().trim().min(1).max(max);
const id = label(80);
const videoInput = z.object({
  id: id.optional(), title: label(95), description: z.string().trim().max(650),
  category: label(42), featured: z.boolean(), published: z.boolean(),
  orientation: z.enum(['landscape', 'portrait', 'square']), upload: id.optional(), cover: id.optional(),
}).strict();
const conflict = 'The portfolio changed in another tab. Refresh before saving again.';

async function saveVideo(data, input) {
  const values = videoInput.parse(input);
  const { id, featured, upload, cover, ...fields } = values;
  const index = data.videos.findIndex(v => v.id === id);
  check(!id || index !== -1, 'Video not found.', 404);
  check(data.categories.includes(values.category), 'Choose a valid category.');
  check(id || upload, 'Select an MP4 to upload.');
  check(id || data.videos.length < 500, 'The catalog is full.');
  const next = { ...(data.videos[index] || { id: randomUUID(), tone: 0 }), ...fields, alt: fields.title };
  if (upload) {
    // The catalog is one document. The revision-conditional write below makes
    // this check atomic with the eventual save, including across server instances.
    check(!data.videos.some(v => v.id !== id && v.cloudId === upload),
      'This video is already in the library. Edit the existing entry instead.', 409);
    const file = await asset('video', upload);
    Object.assign(next, { src: file.url, srcWebm: null, cloudId: file.id, poster: file.poster,
      orientation: file.orientation, coverId: null });
  }
  if (cover) {
    const image = await asset('image', cover);
    next.poster = image.url;
    next.coverId = image.id;
  }
  if (id) data.videos[index] = next;
  else data.videos.unshift(next);
  if (featured && !data.featured.includes(next.id)) data.featured.unshift(next.id);
  if (!featured) data.featured = data.featured.filter(x => x !== next.id);
}

function category(data, input) {
  const { current, name } = z.object({ current: label(42).optional(), name: label(42).optional() }).strict().parse(input);
  const index = data.categories.indexOf(current);
  check(!current || index >= 0, 'Category not found.');
  if (name) {
    const taken = ['All', ...extras, ...data.categories.filter(x => x !== current)].map(x => x.toLowerCase());
    check(!taken.includes(name.toLowerCase()), 'Choose a different category name.');
    if (!current) {
      check(data.categories.length < 30, 'The category limit has been reached.');
      data.categories.push(name);
    } else {
      data.categories[index] = name;
      data.videos = data.videos.map(v => v.category === current ? { ...v, category: name } : v);
    }
  } else {
    check(current && data.categories.length > 1 && !data.videos.some(v => v.category === current),
      'Keep one category and move all videos out before deleting.');
    data.categories.splice(index, 1);
  }
}

async function profile(data, input) {
  const { email, phone, founders } = z.object({
    email: z.string().trim().email().max(200), phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/),
    founders: z.array(z.object({ name: label(65), treatment: label(60),
      instagram: z.string().trim().regex(/^(@?[a-zA-Z0-9_.]{1,30})?$/), image: id.optional() }).strict()).length(2),
  }).strict().parse(input);
  const updated = [];
  for (const [index, f] of founders.entries()) {
    const old = data.profile.founders[index];
    updated.push({ ...old, name: f.name, treatment: f.treatment,
      instagram: f.instagram ? 'https://www.instagram.com/' + f.instagram.replace(/^@/, '') + '/' : '',
      portrait: f.image ? (await asset('image', f.image)).url : old.portrait });
  }
  data.profile = { email, phone, phoneDisplay: phone === data.profile.phone ? data.profile.phoneDisplay : phone, founders: updated };
}

export async function editCatalog(action, body) {
  const { revision, input } = z.object({ revision: z.number().int().nonnegative(), input: z.unknown() }).strict().parse(body);
  const data = await loadCatalog();
  check(data.revision === revision, conflict, 409);
  switch (action) {
    case 'video': await saveVideo(data, input); break;
    case 'remove': {
      const key = id.parse(input);
      check(data.videos.some(v => v.id === key), 'Video not found.', 404);
      data.videos = data.videos.filter(v => v.id !== key);
      data.featured = data.featured.filter(x => x !== key);
      break;
    }
    case 'order': {
      const { ids, reel } = z.object({ ids: z.array(id).max(500), reel: z.boolean() }).strict().parse(input);
      const current = reel ? data.featured : data.videos.map(v => v.id);
      check(ids.length === current.length && new Set(ids).size === current.length &&
        ids.every(key => current.includes(key)), 'Invalid order.');
      if (reel) data.featured = ids;
      else data.videos = ids.map(key => data.videos.find(v => v.id === key));
      break;
    }
    case 'category': category(data, input); break;
    case 'profile': await profile(data, input); break;
    default: check(false, 'Unknown operation.', 404);
  }
  const { _id, ...next } = data;
  const saved = await Catalog.findOneAndUpdate({ _id, revision }, { $set: { ...next, revision: revision + 1 } }, { returnDocument: 'after' }).lean();
  check(saved, conflict, 409);
  return saved;
}
