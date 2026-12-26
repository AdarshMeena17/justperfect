import { randomUUID } from 'node:crypto';
import { v2 as cloud } from 'cloudinary';
import { check, ApiError } from './auth.js';

const rules = {
  video: { formats: ['mp4'], max: 100000000 },
  image: { formats: ['jpg', 'jpeg', 'webp', 'png'], max: 10000000 },
};
const positiveInteger = value => Number.isSafeInteger(value) && value > 0;

function validDeliveryUrl(value, kind, id, format) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    const prefix = '/' + process.env.CLOUDINARY_CLOUD_NAME + '/' + kind + '/upload/';
    const path = url.pathname.slice(prefix.length).replace(/^v\d+\//, '');
    return url.protocol === 'https:' && url.hostname === 'res.cloudinary.com' &&
      !url.port && !url.username && !url.password && !url.search && !url.hash &&
      url.pathname.startsWith(prefix) && path === id + '.' + format;
  } catch {
    return false;
  }
}

export const hasCloud = () => Boolean(process.env.CLOUDINARY_CLOUD_NAME &&
  process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
function configure() {
  check(hasCloud(), 'Connect Cloudinary before uploading files.', 503);
  cloud.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET, secure: true });
}
export function signUpload(kind) {
  check(['video', 'image'].includes(kind), 'Unsupported media type.');
  configure();
  const params = {
    timestamp: Math.floor(Date.now() / 1000), public_id: 'justperfect/' + kind + '/' + randomUUID(),
    overwrite: 'false', allowed_formats: rules[kind].formats.join(','),
  };
  const signature = cloud.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET);
  return { params: { ...params, signature, api_key: process.env.CLOUDINARY_API_KEY },
    endpoint: 'https://api.cloudinary.com/v1_1/' + process.env.CLOUDINARY_CLOUD_NAME + '/' + kind + '/upload' };
}

// Only reference files confirmed by the provider. The browser cannot set an arbitrary URL.
export async function asset(kind, id) {
  check(Object.hasOwn(rules, kind), 'Unsupported media type.');
  check(typeof id === 'string' && id.startsWith('justperfect/' + kind + '/') &&
    /^justperfect\/(image|video)\/[a-f0-9-]{36}$/.test(id), 'Invalid upload ID.');
  configure();
  let file;
  // The standard resource response omits video duration. Ask Cloudinary for
  // media metadata before validating that an uploaded MP4 is a playable video.
  try { file = await cloud.api.resource(id, { resource_type: kind, type: 'upload', ...(kind === 'video' && { media_metadata: true }) }); }
  catch { throw new ApiError(422, 'Could not verify your upload. Check the Cloudinary account and try saving again.'); }
  check(file && file.resource_type === kind && file.public_id === id && file.type === 'upload' &&
    positiveInteger(file.bytes) && file.bytes <= rules[kind].max && rules[kind].formats.includes(file.format) &&
    positiveInteger(file.width) && positiveInteger(file.height), 'Invalid file format or size.');
  if (kind === 'video') {
    check(Number.isFinite(file.duration) && file.duration > 0, 'Could not verify the uploaded video duration. Try saving again.', 422);
  }
  check(validDeliveryUrl(file.secure_url, kind, id, file.format),
    'Cloudinary returned an invalid media delivery URL. Try saving again.', 422);
  const result = { url: file.secure_url, id };
  if (kind === 'video') {
    result.orientation = file.width === file.height ? 'square' : file.width > file.height ? 'landscape' : 'portrait';
    result.poster = cloud.url(id, { resource_type: 'video', format: 'jpg', version: file.version,
      width: 800, crop: 'limit', start_offset: '0', secure: true });
  }
  return result;
}
