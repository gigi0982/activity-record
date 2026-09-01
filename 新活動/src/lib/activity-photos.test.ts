import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAX_ACTIVITY_PHOTO_DATA_URL_LENGTH,
  MAX_ACTIVITY_PHOTO_SOURCE_SIZE,
  parseActivityPhotos,
  validateActivityPhotoSource,
} from './activity-photos';

describe('activity photos', () => {
  const jpeg = 'data:image/jpeg;base64,/9j/AA==';

  it('accepts at most four image data URLs or remote URLs', () => {
    assert.deepEqual(
      parseActivityPhotos([jpeg, 'https://example.com/1.jpg', 'https://example.com/2.jpg', 'https://example.com/3.jpg'].join('\n')),
      [jpeg, 'https://example.com/1.jpg', 'https://example.com/2.jpg', 'https://example.com/3.jpg']
    );
    assert.throws(() => parseActivityPhotos([jpeg, jpeg, jpeg, jpeg, jpeg].join('\n')), /最多 4 張/);
  });

  it('rejects invalid or oversized photo payloads', () => {
    assert.throws(() => parseActivityPhotos('data:image/svg+xml;base64,PHN2Zz4='), /格式錯誤/);
    assert.throws(
      () => parseActivityPhotos(`data:image/jpeg;base64,${'A'.repeat(MAX_ACTIVITY_PHOTO_DATA_URL_LENGTH)}`),
      /容量過大/
    );
    assert.throws(() => parseActivityPhotos('javascript:alert(1)'), /HTTP 或 HTTPS/);
  });

  it('validates source file type, extension, and size before browser decoding', () => {
    assert.doesNotThrow(() => validateActivityPhotoSource({ name: 'activity.jpg', type: 'image/jpeg', size: 1024 }));
    assert.throws(() => validateActivityPhotoSource({ name: 'activity.svg', type: 'image/svg+xml', size: 1024 }), /只接受/);
    assert.throws(
      () => validateActivityPhotoSource({ name: 'activity.jpg', type: 'image/jpeg', size: MAX_ACTIVITY_PHOTO_SOURCE_SIZE + 1 }),
      /20MB/
    );
  });
});
