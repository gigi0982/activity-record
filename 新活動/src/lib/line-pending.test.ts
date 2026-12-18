import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canHandlePendingRegistration } from './line-pending';

describe('canHandlePendingRegistration', () => {
  const names = ['王小明', '李明', '林美麗'];

  it('總管理員看得到全部', () => {
    assert.equal(canHandlePendingRegistration('superAdmin', null, []), true);
  });

  it('其他帳號只看得到姓名對得上本據點長者的申請', () => {
    for (const role of ['financeAdmin', 'siteAdmin', 'staff'] as const) {
      assert.equal(canHandlePendingRegistration(role, '王 小明 阿公', names), true);
      assert.equal(canHandlePendingRegistration(role, '長輩是王小明。', names), true);
      assert.equal(canHandlePendingRegistration(role, '我阿嬤林美麗', names), true);
      // 另一個據點的「陳林美麗」不是本據點的「林美麗」。
      assert.equal(canHandlePendingRegistration(role, '陳林美麗', names), false);
      assert.equal(canHandlePendingRegistration(role, '陳林美麗阿嬤', names), false);
      assert.equal(canHandlePendingRegistration(role, '王小明的哥哥', names), false);
      assert.equal(canHandlePendingRegistration(role, '李明', names), true);
      assert.equal(canHandlePendingRegistration(role, '李明華', names), false);
      assert.equal(canHandlePendingRegistration(role, '陳大同', names), false);
      assert.equal(canHandlePendingRegistration(role, null, names), false);
      assert.equal(canHandlePendingRegistration(role, '  ', names), false);
    }
  });
});
