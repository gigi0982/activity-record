import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ACTIVITY_PHOTO_BUCKET,
  buildStorageObjectPath,
  extractStorageObjectPath,
  parseDataUrl,
} from './supabase-storage';

describe('parseDataUrl', () => {
  it('extracts mime type and bytes from a data URL', () => {
    const parsed = parseDataUrl('data:image/webp;base64,aGVsbG8=');
    assert.equal(parsed?.contentType, 'image/webp');
    assert.equal(parsed?.bytes.toString('utf8'), 'hello');
  });

  it('returns null for anything that is not a base64 data URL', () => {
    assert.equal(parseDataUrl('https://example.com/a.jpg'), null);
    assert.equal(parseDataUrl('data:image/webp,notbase64'), null);
    assert.equal(parseDataUrl(''), null);
  });
});

describe('buildStorageObjectPath', () => {
  it('uses the extension matching the content type', () => {
    assert.match(buildStorageObjectPath('activities', 'image/webp'), /^activities\/\d{4}-\d{2}-\d{2}\/\d+-[a-z0-9]+\.webp$/);
    assert.match(buildStorageObjectPath('activities', 'application/pdf'), /\.pdf$/);
    assert.match(buildStorageObjectPath('activities', 'image/jpeg'), /\.jpg$/);
  });

  it('generates a unique path per call so uploads never overwrite each other', () => {
    const paths = new Set(Array.from({ length: 50 }, () => buildStorageObjectPath('activities', 'image/webp')));
    assert.equal(paths.size, 50);
  });
});

describe('extractStorageObjectPath', () => {
  it('recovers the object path from a public URL', () => {
    const url = `https://demo.supabase.co/storage/v1/object/public/${ACTIVITY_PHOTO_BUCKET}/activities/2026-07-30/1-abc.webp`;
    assert.equal(extractStorageObjectPath(url, ACTIVITY_PHOTO_BUCKET), 'activities/2026-07-30/1-abc.webp');
  });

  it('returns null for legacy base64 photos and unrelated URLs', () => {
    assert.equal(extractStorageObjectPath('data:image/webp;base64,aGk=', ACTIVITY_PHOTO_BUCKET), null);
    assert.equal(extractStorageObjectPath('https://example.com/a.jpg', ACTIVITY_PHOTO_BUCKET), null);
  });
});
