import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thumbnailCrop } from '../src/admin/thumbnail.js';

test('original crop keeps the full video and bounds the exported resolution', () => {
  const crop = thumbnailCrop(1920, 1080, 'original', 1, 50, 50);
  assert.deepEqual(crop, {
    x: 0, y: 0, width: 1920, height: 1080, outputWidth: 1280, outputHeight: 720,
  });
});

test('landscape crop of a portrait frame is centered and can move to either edge', () => {
  const center = thumbnailCrop(720, 1280, 'landscape', 1, 50, 50);
  assert.equal(center.width, 720);
  assert.equal(center.height, 405);
  assert.equal(center.y, 437.5);
  assert.equal(thumbnailCrop(720, 1280, 'landscape', 1, 0, 0).y, 0);
  assert.equal(thumbnailCrop(720, 1280, 'landscape', 1, 100, 100).y, 875);
});

test('zoomed square and portrait crops remain inside the source frame at extreme positions', () => {
  for (const aspect of ['square', 'portrait']) {
    for (const position of [0, 50, 100]) {
      const crop = thumbnailCrop(1920, 1080, aspect, 3, position, position);
      assert(crop.x >= 0 && crop.y >= 0);
      assert(crop.x + crop.width <= 1920);
      assert(crop.y + crop.height <= 1080);
      assert(crop.outputWidth <= 1280 && crop.outputHeight <= 1280);
      if (aspect === 'square') assert.equal(crop.outputWidth, crop.outputHeight);
    }
  }
});

test('zero-sized and non-finite video dimensions are rejected', () => {
  assert.throws(() => thumbnailCrop(0, 720, 'original', 1, 50, 50));
  assert.throws(() => thumbnailCrop(720, Infinity, 'original', 1, 50, 50));
});
