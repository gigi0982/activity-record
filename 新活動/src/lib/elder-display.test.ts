import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildElderLabelMap } from './elder-display';

describe('buildElderLabelMap', () => {
  it('keeps plain names when there is no duplicate', () => {
    const labels = buildElderLabelMap([
      { id: 'e1', name: '王小明', caseNumber: '114B001' },
      { id: 'e2', name: '陳小華', caseNumber: '114B002' },
    ]);
    assert.equal(labels.get('e1'), '王小明');
    assert.equal(labels.get('e2'), '陳小華');
  });

  it('adds the case number to distinguish same-name elders', () => {
    const labels = buildElderLabelMap([
      { id: 'e1', name: '王小明', caseNumber: '114B001' },
      { id: 'e2', name: '王小明', caseNumber: '114B002' },
    ]);
    assert.equal(labels.get('e1'), '王小明（114B001）');
    assert.equal(labels.get('e2'), '王小明（114B002）');
  });

  it('falls back to birth date when the case number is missing', () => {
    const labels = buildElderLabelMap([
      { id: 'e1', name: '王小明', caseNumber: null, birthDate: '1940-03-02' },
      { id: 'e2', name: '王小明', caseNumber: null, birthDate: new Date('1948-11-20T00:00:00Z') },
    ]);
    assert.equal(labels.get('e1'), '王小明（1940-03-02）');
    assert.equal(labels.get('e2'), '王小明（1948-11-20）');
  });

  it('falls back to an id fragment when nothing else distinguishes them', () => {
    const labels = buildElderLabelMap([
      { id: 'abcdef12-0000', name: '王小明' },
      { id: 'ffffffff-1111', name: '王小明' },
    ]);
    assert.equal(labels.get('abcdef12-0000'), '王小明（abcdef12）');
    assert.notEqual(labels.get('abcdef12-0000'), labels.get('ffffffff-1111'));
  });
});
