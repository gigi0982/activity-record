import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ACTIVITY_DRAFT_TTL_MS,
  readActivityDraft,
  resolveDraftPhotos,
  writeActivityDraft,
  type ActivityDraft,
  type DraftStorage,
} from './activity-draft';

/** 空間有限的假 localStorage：寫入內容超過上限就丟 QuotaExceeded。 */
function fakeStorage(limit = Infinity) {
  const data = new Map<string, string>();
  const storage: DraftStorage = {
    getItem: (key) => data.get(key) ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => {
      if (value.length > limit) throw new Error('QuotaExceededError');
      data.set(key, value);
    },
  };
  return { storage, data };
}

const SAVED = ['https://example.com/saved-photo.jpg'];
const draft = (over: Partial<ActivityDraft> = {}): ActivityDraft => ({
  version: 1,
  savedAt: 0,
  values: { topic: '改過的主題', photos: over.photos?.join('\n') ?? '' },
  participants: [],
  photos: [],
  photosOmitted: false,
  ...over,
});

describe('activity draft photos', () => {
  it('keeps only text when the photos do not fit, and marks the photos as not stored', () => {
    const big = 'data:image/jpeg;base64,' + 'A'.repeat(5000);
    const { storage } = fakeStorage(1000);
    assert.equal(writeActivityDraft(storage, 'k', draft({ photos: [big] })), 'photos-omitted');

    const restored = readActivityDraft(storage, 'k');
    assert.equal(restored?.photosOmitted, true);
    assert.equal(restored?.values.topic, '改過的主題');
    // 只改文字的草稿還原後，活動原有的照片必須留著
    assert.deepEqual(resolveDraftPhotos(restored, SAVED), SAVED);
  });

  it('keeps the intent when the user really removed every photo', () => {
    const { storage } = fakeStorage();
    assert.equal(writeActivityDraft(storage, 'k', draft({ photos: [] })), 'full');

    const restored = readActivityDraft(storage, 'k');
    assert.equal(restored?.photosOmitted, false);
    assert.deepEqual(resolveDraftPhotos(restored, SAVED), []);
  });

  it('restores the draft photos when they were stored', () => {
    const { storage } = fakeStorage();
    writeActivityDraft(storage, 'k', draft({ photos: ['https://example.com/new.jpg'] }));
    assert.deepEqual(resolveDraftPhotos(readActivityDraft(storage, 'k'), SAVED), ['https://example.com/new.jpg']);
  });

  it('treats an old draft with an empty photo list as "not stored", never as a deletion', () => {
    const { storage, data } = fakeStorage();
    data.set('k', JSON.stringify({ version: 1, savedAt: 0, values: {}, participants: [], photos: [] }));
    assert.deepEqual(resolveDraftPhotos(readActivityDraft(storage, 'k', 1), SAVED), SAVED);
  });

  it('uses the saved photos when there is no draft at all', () => {
    assert.deepEqual(resolveDraftPhotos(null, SAVED), SAVED);
  });

  it('reports failure when even the text does not fit', () => {
    const { storage } = fakeStorage(10);
    assert.equal(writeActivityDraft(storage, 'k', draft({ photos: ['x'] })), 'failed');
  });

  it('drops drafts older than the retention window', () => {
    const { storage, data } = fakeStorage();
    writeActivityDraft(storage, 'k', draft(), 0);
    assert.ok(readActivityDraft(storage, 'k', ACTIVITY_DRAFT_TTL_MS - 1));
    assert.equal(readActivityDraft(storage, 'k', ACTIVITY_DRAFT_TTL_MS + 1), null);
    assert.equal(data.has('k'), false);
  });
});
