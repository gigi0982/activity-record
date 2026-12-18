import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activityVersion } from './activity-version';

const participant = (elderId: string) => ({ elderId, focusScore: null, interactionScore: null, attentionScore: null, level: null, notes: null });
const activity = {
  date: new Date('2026-12-01T00:00:00Z'), time: '上午', topic: '手作', activityName: null, purposes: [],
  leader: null, coLeader: null, recorder: null, materials: null, notes: null, photos: [],
  participants: [participant('a'), participant('b')],
};

test('參與者順序不影響版本，增減參與者或改評分就換版本', () => {
  const base = activityVersion(activity);
  assert.equal(activityVersion({ ...activity, participants: [participant('b'), participant('a')] }), base);
  assert.notEqual(activityVersion({ ...activity, participants: [participant('a')] }), base);
  assert.notEqual(activityVersion({ ...activity, participants: [participant('a'), { ...participant('b'), focusScore: 3 }] }), base);
});
