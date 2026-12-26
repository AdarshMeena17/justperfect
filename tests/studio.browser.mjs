import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { v2 as cloud } from 'cloudinary';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { Admin, Catalog, connect } from '../server/db.js';
import { media, CATEGORIES, marqueeIds } from '../src/data/media.js';

const email = 'browser-test@studio.example';
const password = randomBytes(16).toString('hex');
const cloudName = 'browser-test-only';
const files = new Map();
const errors = [];
let db, server, child, browser, context, admin, publicPage, base, port;
let uploads = 0;
let failNextVideo = true;
let uploadedId;

function button(page, name) {
  return page.getByRole('button', { name, exact: true });
}
function navigate(name) {
  return admin.locator('nav').getByRole('button', { name, exact: true }).click();
}
async function waitCount(page, selector, count) {
  await page.waitForFunction(({ selector, count }) =>
    document.querySelectorAll(selector).length === count, { selector, count });
}
async function loadPublic(count) {
  await publicPage.goto(base + '/');
  await waitCount(publicPage, '.grid__card', count);
}
async function dashboardCount(count) {
  await admin.waitForFunction(count => [...document.querySelectorAll('.stats button')].some(
    el => el.textContent.includes('Total videos') && el.querySelector('b')?.textContent === String(count)
  ), count);
}
async function closePreview() {
  if (!server) return;
  server.httpServer.closeAllConnections();
  await server.close();
  server = null;
}

before(async () => {
  db = await MongoMemoryServer.create({ binary: { version: '7.0.24' }, instance: { ip: '127.0.0.1' } });
  // Override every provider variable before starting the application. Never use .env.local's
  // real credentials, even if its values are present in the development environment.
  Object.assign(process.env, {
    MONGODB_URI: db.getUri('browser-regression'),
    JWT_SECRET: randomBytes(48).toString('hex'),
    CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: '123',
    CLOUDINARY_API_SECRET: 'mock-secret-for-tests-only',
  });
  delete process.env.VERCEL;
  await connect();
  await Admin.create({ email, hash: await bcrypt.hash(password, 10) });
  cloud.api.resource = async (id, options) => {
    const kind = options.resource_type;
    assert.equal(files.get(id), kind);
    if (kind === 'video') assert.equal(options.media_metadata, true);
    const format = kind === 'image' ? 'jpg' : 'mp4';
    const result = {
      public_id: id, resource_type: kind, type: 'upload', format, bytes: 2048,
      width: 1280, height: 720, version: 1, duration: 2,
      secure_url: 'https://res.cloudinary.com/' + cloudName + '/' + kind + '/upload/v1/' + id + '.' + format,
    };
    if (kind === 'video' && failNextVideo) {
      failNextVideo = false;
      delete result.secure_url;
    }
    return result;
  };
  server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  port = server.httpServer.address().port;
  base = 'http://127.0.0.1:' + port;
  browser = await chromium.launch({ executablePath: chromium.executablePath(), headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  context.setDefaultTimeout(20000);
  await context.route('**/*', async route => {
    const url = route.request().url();
    if (url.startsWith('https://api.cloudinary.com/v1_1/' + cloudName + '/')) {
      const kind = url.includes('/image/upload') ? 'image' : 'video';
      const form = route.request().postDataBuffer().toString('latin1');
      const id = form.match(/name="public_id"\r\n\r\n([^\r\n]+)/)?.[1];
      assert(id?.startsWith('justperfect/' + kind + '/'));
      files.set(id, kind);
      uploads++;
      return route.fulfill({
        status: 201, contentType: 'application/json', headers: { 'access-control-allow-origin': base },
        body: JSON.stringify({ public_id: id, resource_type: kind }),
      });
    }
    if (url.startsWith('https://res.cloudinary.com/' + cloudName + '/')) {
      const image = url.includes('/image/upload') || url.endsWith('.jpg');
      return route.fulfill({ path: 'public' + (image ? media[0].poster : media[0].src),
        contentType: image ? 'image/jpeg' : 'video/mp4', headers: { 'access-control-allow-origin': '*' } });
    }
    if (url.startsWith(base + '/')) return route.continue();
    return route.abort();
  });
  admin = await context.newPage();
  publicPage = await context.newPage();
  for (const page of [admin, publicPage]) page.on('pageerror', error => errors.push(error.message));
});

after(async () => {
  await browser?.close();
  await closePreview();
  if (child && child.exitCode === null && child.signalCode === null) {
    const stopped = once(child, 'exit');
    child.kill();
    await stopped;
  }
  await mongoose.disconnect();
  await db?.stop();
});

test('built admin routes, invalid and valid login, HttpOnly cookie, and hard reload', async () => {
  await admin.goto(base + '/admin/videos');
  await button(admin, 'Sign in').waitFor();
  assert.equal(await admin.locator('.login').evaluate(el => getComputedStyle(el).display), 'grid');
  assert(await admin.evaluate(() => [...document.styleSheets].some(sheet =>
    sheet.href && /\/assets\/Admin-[\w-]+\.css$/.test(new URL(sheet.href).pathname)
  )), 'The production admin stylesheet must be loaded on direct navigation.');
  assert.equal(await admin.locator('.film-main').count(), 0);
  await admin.locator('[name=email]').fill(email);
  await admin.locator('[name=password]').fill('incorrect');
  await button(admin, 'Sign in').click();
  await admin.getByText('Email or password is incorrect.').waitFor();
  await admin.locator('[name=password]').fill(password);
  await button(admin, 'Sign in').click();
  await waitCount(admin, '.film-main', 25);
  assert((await context.cookies()).some(c => c.name === 'jp-session' && c.httpOnly && c.sameSite === 'Strict'));
  assert(!await admin.evaluate(() => document.cookie.includes('jp-session')));
  await admin.reload();
  await waitCount(admin, '.film-main', 25);
});

test('public portfolio filters, featured reel, no wedding content or admin navigation', async () => {
  await loadPublic(25);
  assert.equal(await publicPage.locator('.chips button').count(), CATEGORIES.length + 1);
  assert.equal(await publicPage.locator('.mq__half').first().locator('li').count(), marqueeIds.length);
  assert.equal(await publicPage.locator('a[href^="/admin"]').count(), 0);
  assert.doesNotMatch(await publicPage.locator('body').innerText(), /wedding/i);
  for (const category of CATEGORIES) {
    await button(publicPage, category).click();
    await waitCount(publicPage, '.grid__card', media.filter(item => item.category === category).length);
  }
  await button(publicPage, 'All').click();
  await waitCount(publicPage, '.grid__card', 25);
});

test('all original thumbnails decode and videos play', { timeout: 180000 }, async () => {
  const result = await publicPage.evaluate(async items => {
    const posters = await Promise.all(items.map(async item => {
      const image = new Image();
      image.src = item.poster;
      try { await image.decode(); return image.naturalWidth > 0; } catch { return false; }
    }));
    const failures = [];
    for (const item of items) {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.src = item.src;
      let timer;
      try {
        await Promise.race([video.play(), new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Playback timeout')), 6000);
        })]);
        if (!Number.isFinite(video.duration) || video.duration <= 0 || video.videoWidth <= 0 || video.paused)
          failures.push(item.id);
      } catch { failures.push(item.id); }
      finally { clearTimeout(timer); video.pause(); video.removeAttribute('src'); video.load(); }
    }
    return { posters: posters.filter(Boolean).length, failures };
  }, media.map(({ id, src, poster }) => ({ id, src, poster })));
  assert.equal(result.posters, 25);
  assert.deepEqual(result.failures, []);
});

test('viewer restores focus to the exact gallery or reel button for mouse and keyboard', async () => {
  for (const selector of ['.grid__card', '.mq__half:first-child .mc']) {
    const card = publicPage.locator(selector).first();
    for (const method of ['pointer', 'keyboard']) {
      await card.focus();
      if (method === 'pointer') {
        // Clicking the nested video previously left focus on the video instead of the button.
        await card.locator('video').click();
      } else await publicPage.keyboard.press('Enter');
      await publicPage.locator('.viewer video').waitFor();
      await publicPage.waitForFunction(() => document.activeElement.classList.contains('viewer__close'));
      if (method === 'pointer') {
        await publicPage.locator('.viewer video').evaluate(async video => { video.muted = true; await video.play(); });
      }
      await publicPage.keyboard.press('Escape');
      await publicPage.locator('.viewer').waitFor({ state: 'detached' });
      await card.evaluate(el => {
        if (document.activeElement === el) return;
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Focus was not restored to the card')), 1500);
          el.addEventListener('focus', () => { clearTimeout(timer); resolve(); }, { once: true });
        });
      });
      assert(await card.evaluate(el => document.activeElement === el));
    }
  }
});

test('responsive public and admin layouts and mobile admin navigation', async () => {
  for (const width of [390, 768, 1440]) {
    for (const page of [admin, publicPage]) {
      await page.setViewportSize({ width, height: 844 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
  }
  await admin.setViewportSize({ width: 390, height: 844 });
  await button(admin, 'Open menu').click();
  await navigate('Featured reel');
  await admin.getByRole('heading', { name: 'Featured reel', exact: true }).waitFor();
  await admin.setViewportSize({ width: 1440, height: 900 });
  await navigate('Video library');
});

test('existing video thumbnail can be generated from a selected frame, cropped, zoomed, and saved without uploading video', async () => {
  const before = await Catalog.findById('studio').lean();
  const item = before.videos.find(video => video.id === media[0].id);
  const count = uploads;
  await button(admin, 'Edit ' + item.title).click();
  await button(admin, 'Choose video frame').click();
  const picker = admin.locator('.frame-editor');
  const time = picker.getByRole('slider', { name: 'Thumbnail frame time' });
  await admin.waitForFunction(() => Number(document.querySelector('[aria-label="Thumbnail frame time"]')?.max) > 0);
  const max = Number(await time.getAttribute('max'));
  await time.fill(String(Math.min(2, Math.floor(max * 10) / 10)));
  await picker.getByLabel('Crop ratio').selectOption('square');
  await picker.getByRole('slider', { name: 'Thumbnail zoom' }).fill('1.5');
  await picker.getByRole('slider', { name: 'Horizontal crop position' }).fill('75');
  await picker.getByRole('slider', { name: 'Vertical crop position' }).fill('25');
  await admin.waitForFunction(() => {
    const canvas = document.querySelector('.frame-editor canvas');
    return canvas && canvas.width === canvas.height && canvas.width > 0;
  });
  await button(picker, 'Use this thumbnail').click();
  await picker.waitFor({ state: 'detached' });
  await admin.getByText('Video frame selected', { exact: true }).waitFor();
  const image = admin.getByAltText('Thumbnail preview', { exact: true });
  await admin.waitForFunction(() => {
    const img = document.querySelector('.thumbnail-settings__image');
    return img?.src.startsWith('blob:') && img.naturalWidth > 0 && img.naturalWidth === img.naturalHeight;
  });
  assert((await image.getAttribute('src')).startsWith('blob:'));
  await button(admin, 'Save & publish').click();
  await admin.locator('dialog').waitFor({ state: 'detached' });
  const after = await Catalog.findById('studio').lean();
  const updated = after.videos.find(video => video.id === item.id);
  assert.equal(after.videos.length, before.videos.length);
  assert.equal(updated.src, item.src);
  assert(updated.coverId && updated.poster.includes(updated.coverId));
  assert.equal(uploads, count + 1);
  assert.equal(files.get(updated.coverId), 'image');
  await loadPublic(25);
  assert((await publicPage.locator('.grid__card').first().locator('img').getAttribute('src')).includes(updated.coverId));
});

test('a newly selected local video supports frame cropping and switching to a custom thumbnail before saving', async () => {
  const count = uploads;
  await button(admin, 'Add video').click();
  await admin.getByLabel('Select or drop your video').setInputFiles('public' + media[0].src);
  await button(admin, 'Choose video frame').click();
  const picker = admin.locator('.frame-editor');
  await picker.getByLabel('Crop ratio').selectOption('landscape');
  await picker.getByRole('slider', { name: 'Thumbnail zoom' }).fill('2');
  await button(picker, 'Use this thumbnail').click();
  await picker.waitFor({ state: 'detached' });
  await admin.waitForFunction(() => {
    const img = document.querySelector('.thumbnail-settings__image');
    return img?.naturalWidth > 0 && Math.abs(img.naturalWidth / img.naturalHeight - 16 / 9) < 0.02;
  });
  await admin.getByLabel('Custom thumbnail (optional)').setInputFiles('public' + media[0].poster);
  await admin.getByText('Custom image selected', { exact: true }).waitFor();
  await button(admin.locator('dialog').locator('footer'), 'Cancel').click();
  await admin.locator('dialog').waitFor({ state: 'detached' });
  assert.equal(uploads, count);
});

test('mock upload retries without uploading again, draft remains hidden, publish updates dashboard and gallery', async () => {
  const count = uploads;
  await button(admin, 'Add video').click();
  await admin.getByLabel('Select or drop your video').setInputFiles({
    name: 'mock.mp4', mimeType: 'video/mp4', buffer: Buffer.from('simulated video'),
  });
  await admin.getByLabel('Custom thumbnail (optional)').setInputFiles({
    name: 'mock.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('simulated image'),
  });
  await admin.getByPlaceholder('Project name').fill('Browser QA film');
  await admin.getByLabel('Feature in the homepage reel').check();
  await button(admin, 'Save draft').click();
  await admin.getByText(/invalid media delivery URL/).waitFor();
  assert.equal((await Catalog.findById('studio').lean()).videos.length, 25);
  assert.equal(uploads, count + 2);
  await button(admin, 'Save draft').click();
  await admin.locator('dialog').waitFor({ state: 'detached' });
  await waitCount(admin, '.film-main', 26);
  assert.equal(uploads, count + 2);
  const draft = (await Catalog.findById('studio').lean()).videos[0];
  uploadedId = draft.id;
  assert.equal(draft.published, false);
  assert.equal(draft.orientation, 'landscape');
  assert(draft.coverId);
  await loadPublic(25);
  assert.equal(await publicPage.getByText('Browser QA film', { exact: true }).count(), 0);
  await button(admin, 'Edit Browser QA film').click();
  await button(admin, 'Choose video frame').click();
  const picker = admin.locator('.frame-editor');
  await picker.getByLabel('Crop ratio').selectOption('portrait');
  await button(picker, 'Use this thumbnail').click();
  await picker.waitFor({ state: 'detached' });
  await admin.getByText('Video frame selected', { exact: true }).waitFor();
  await admin.getByLabel('Publish on the website').check();
  await button(admin, 'Save & publish').click();
  await admin.locator('dialog').waitFor({ state: 'detached' });
  assert.equal(uploads, count + 3);
  await loadPublic(26);
  await waitCount(publicPage, '.mq__half:first-child li', 11);
  const thumbnail = publicPage.locator('.grid__card img').first();
  await thumbnail.scrollIntoViewIfNeeded();
  await publicPage.waitForFunction(() => document.querySelector('.grid__card img')?.naturalWidth > 0);
  await navigate('Overview');
  await dashboardCount(26);
});

test('persisted session, catalog and public count survive a full application process restart', { timeout: 40000 }, async () => {
  await admin.goto('about:blank');
  await publicPage.goto('about:blank');
  await closePreview();
  await mongoose.disconnect();
  // The fresh Node process inherits only the temporary database and fake Cloudinary config.
  child = spawn(process.execPath, ['--input-type=module', '-e',
    'import {preview} from "vite"; await preview({preview:{host:"127.0.0.1",strictPort:true,port:' + port + '}});'],
  { cwd: process.cwd(), env: process.env, stdio: 'ignore', windowsHide: true });
  let started = false;
  for (let i = 0; i < 60; i++) {
    try {
      const result = await fetch(base + '/');
      if (result.ok) { started = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert(started, 'Restarted server did not become available.');
  await admin.goto(base + '/admin/dashboard');
  await dashboardCount(26);
  await loadPublic(26);
  assert((await publicPage.getByText('Browser QA film', { exact: true }).count()) > 0);
  const catalog = await (await context.request.get(base + '/api/studio?action=dashboard')).json();
  assert(catalog.catalog.videos.some(video => video.id === uploadedId && video.published));
});

test('featured ordering, unpublish and delete propagate to public website without another upload', async () => {
  const count = uploads;
  await navigate('Featured reel');
  await button(admin, 'Move down Browser QA film').click();
  await admin.locator('.film-main').first().filter({ hasText: media[0].title }).waitFor();
  await loadPublic(26);
  assert.match(await publicPage.locator('.mq__item button').first().getAttribute('aria-label'), new RegExp(media[0].title));
  await navigate('Video library');
  await button(admin, 'Edit Browser QA film').click();
  await admin.getByLabel('Publish on the website').uncheck();
  await button(admin, 'Save draft').click();
  await admin.locator('dialog').waitFor({ state: 'detached' });
  await loadPublic(25);
  await button(admin, 'Remove Browser QA film').click();
  await button(admin.locator('dialog'), 'Remove').click();
  await admin.locator('dialog').waitFor({ state: 'detached' });
  await waitCount(admin, '.film-main', 25);
  assert.equal(uploads, count);
});

test('booking validation, WhatsApp/email links, enquiry inbox, status and delete', async () => {
  await loadPublic(25);
  await button(publicPage, 'Prepare enquiry').click();
  await publicPage.getByText('Please fix the highlighted fields.').waitFor();
  await publicPage.fill('#f-name', 'QA Visitor');
  await publicPage.fill('#f-phone', '0000000000');
  await publicPage.selectOption('#f-type', 'Events');
  await publicPage.fill('#f-brief', 'Local browser test, do not contact.');
  await button(publicPage, 'Prepare enquiry').click();
  const whatsapp = new URL(await publicPage.getByRole('link', { name: 'Send on WhatsApp' }).getAttribute('href'));
  assert.equal(whatsapp.hostname, 'wa.me');
  assert.match(whatsapp.searchParams.get('text'), /QA Visitor/);
  assert.match(await publicPage.getByRole('link', { name: 'Send by email' }).getAttribute('href'), /^mailto:/);
  await publicPage.fill('#f-brief', 'Edited local browser enquiry.');
  assert.equal(await publicPage.getByRole('link', { name: 'Send on WhatsApp' }).count(), 0);
  await button(publicPage, 'Prepare enquiry').click();
  await button(publicPage, 'Send to studio').click();
  await publicPage.getByText('Sent to studio.', { exact: true }).waitFor();
  await navigate('Enquiries');
  const status = admin.getByLabel('Status for QA Visitor');
  await Promise.all([admin.waitForResponse(r => r.url().includes('action=stage') && r.status() === 200),
    status.selectOption('Contacted')]);
  await admin.reload();
  await status.waitFor();
  assert.equal(await status.inputValue(), 'Contacted');
  await button(admin, 'Delete enquiry').click();
  await button(admin.locator('dialog'), 'Delete').click();
  await admin.getByText('No enquiries here yet').waitFor();
});

test('normal-motion hero, scroll navigation, autoplay and pause, reduced-motion preference', async () => {
  await publicPage.emulateMedia({ reducedMotion: 'no-preference' });
  await loadPublic(25);
  await publicPage.waitForFunction(() => Number(getComputedStyle(document.querySelector('.hero__tag')).opacity) > 0.95);
  assert.equal(await publicPage.locator('.hero__canvas,.hero__fallback').count(), 1);
  await publicPage.getByRole('link', { name: 'Explore the work' }).click();
  await publicPage.waitForFunction(() => location.hash === '#work' &&
    Math.abs(document.querySelector('#work').getBoundingClientRect().top) < 250);
  await publicPage.locator('.mq').scrollIntoViewIfNeeded();
  await publicPage.waitForFunction(() => [...document.querySelectorAll('.mq video')].some(video => video.getAttribute('src')));
  await button(publicPage, 'Pause marquee').click();
  await publicPage.waitForFunction(() => [...document.querySelectorAll('.mq video')].every(video => video.paused));
  await publicPage.emulateMedia({ reducedMotion: 'reduce' });
  await loadPublic(25);
  assert(await publicPage.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches));
});

test('sign out revokes session and protected deep links require login; no browser errors', async () => {
  await button(admin, 'Sign out').click();
  await button(admin, 'Sign in').waitFor();
  await admin.goto(base + '/admin/settings');
  await button(admin, 'Sign in').waitFor();
  assert.equal((await context.request.get(base + '/api/studio?action=dashboard')).status(), 401);
  assert.deepEqual(errors, []);
});
