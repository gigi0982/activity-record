import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { returnFormError } from './form-error';

const failWith = (error: Error) => returnFormError(async () => { throw error; });

describe('returnFormError', () => {
  it('中文檢查訊息改用回傳值，成功時原樣回傳', async () => {
    assert.deepEqual(await failWith(new Error('請填寫結案日期')), { errorMessage: '請填寫結案日期' });
    assert.equal(await returnFormError(async () => 'ok'), 'ok');
  });

  it('redirect、內部代碼與函式庫的錯誤照常丟出', async () => {
    class DatabaseError extends Error {}
    for (const error of [new Error('NEXT_REDIRECT'), new Error('FORBIDDEN'), new DatabaseError('寫入失敗 internal detail')]) {
      await assert.rejects(failWith(error), (thrown) => thrown === error);
    }
  });
});
