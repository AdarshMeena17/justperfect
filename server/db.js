import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { CATEGORIES, media, marqueeIds } from '../src/data/media.js';
import { site } from '../src/config/site.js';

const { Schema, model } = mongoose;
const auth = new Schema({
  email: { type: String, required: true, unique: true },
  hash: { type: String, required: true },
  sessions: [String],
}, { timestamps: true });

const catalog = new Schema({
  _id: String, revision: Number, videos: [Schema.Types.Mixed], categories: [String],
  featured: [String], profile: Schema.Types.Mixed,
}, { versionKey: false });

const enquiry = new Schema({
  _id: { type: String, default: randomUUID },
  name: String, phone: String, instagram: String, type: String, date: String,
  location: String, budget: String, brief: String, status: { type: String, default: 'New' },
}, { timestamps: true, versionKey: false });
enquiry.index({ createdAt: -1 });
const limit = new Schema({ _id: String, count: Number, expires: { type: Date, expires: 0 } });
export const Admin = mongoose.models.StudioAdmin || model('StudioAdmin', auth);
export const Catalog = mongoose.models.StudioCatalog || model('StudioCatalog', catalog);
export const Enquiry = mongoose.models.StudioEnquiry || model('StudioEnquiry', enquiry);
export const Limit = mongoose.models.StudioLimit || model('StudioLimit', limit);

let connection;
export async function connect() {
  if (!process.env.MONGODB_URI) throw new Error('Database is not configured');
  if (!connection) {
    connection = mongoose.connect(process.env.MONGODB_URI, {
      maxPoolSize: 6, serverSelectionTimeoutMS: 5500, socketTimeoutMS: 12000,
    }).then(() => Promise.all([Admin.init(), Catalog.init(), Enquiry.init(), Limit.init()]))
      .catch(e => { connection = null; throw e; });
  }
  return connection;
}
export function original() {
  return {
    _id: 'studio', revision: 0, categories: [...CATEGORIES], featured: [...marqueeIds],
    videos: media.map(video => ({ ...video, published: true })),
    profile: {
      phone: site.phone, phoneDisplay: site.phoneDisplay, email: site.email,
      founders: site.founders.map(f => ({ ...f, instagram: site.instagram[f.id] || '' })),
    },
  };
}
export async function loadCatalog() {
  const current = await Catalog.findById('studio').lean();
  if (current) return current;
  try {
    return await Catalog.findOneAndUpdate({ _id: 'studio' }, { $setOnInsert: original() },
      { upsert: true, returnDocument: 'after' }).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Catalog.findById('studio').lean();
  }
}
export function published(data, online = true) {
  const videos = data.videos.filter(v => v.published).map(v => ({
    id: v.id, src: v.src, title: v.title, alt: v.alt, category: v.category, orientation: v.orientation,
    poster: v.poster, description: v.description, tone: v.tone,
  }));
  const visible = new Set(videos.map(v => v.id));
  return {
    videos, categories: data.categories.filter(c => videos.some(v => v.category === c)),
    featured: data.featured.filter(id => visible.has(id)), profile: data.profile, online,
  };
}
