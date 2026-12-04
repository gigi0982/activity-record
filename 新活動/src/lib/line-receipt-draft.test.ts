import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseLineReceiptText } from './line-receipt-draft';

const amount = (text: string) => parseLineReceiptText(text).suggestedAmount;

describe('parseLineReceiptText', () => {
  it('不把日期、份數、發票號碼當金額', () => {
    assert.equal(amount('12/03 支出 便當餐費 300元'), 300);
    assert.equal(amount('便當 3 份 共 300元'), 300);
    assert.equal(amount('12/3 便當 300'), 300);
    assert.equal(amount('115年12月3日 支出 交通 200'), 200);
    assert.equal(amount('12月便當費 3,000'), 3000);
    assert.equal(amount('發票 AB12345678 支出 雜支 85'), 85);
    assert.equal(amount('支出 便當 100'), 100);
    assert.equal(amount('單價100元 3份 共300元'), 300);
  });

  it('明寫的合計優先，有沒有「元」都算', () => {
    assert.equal(amount('支出 便當餐費 合計300（3份，每份100元）'), 300);
    assert.equal(amount('支出 便當餐費 共3份 每份100元 總計 300'), 300);
    assert.equal(amount('共3,000，每份100元'), 3000);
    assert.equal(amount('共2位長者 便當 300元'), 300);
    assert.equal(amount('合計300 合計280'), null);
  });

  it('筆數不能當成合計金額', () => {
    assert.equal(amount('支出 便當餐費 共3筆，金額300元'), 300);
    assert.equal(amount('支出 材料 共 3 筆 300'), 300);
    assert.equal(amount('支出 材料 共3梯，金額300元'), null); // 沒認得的單位：不猜
    assert.equal(amount('支出 材料 共300支出'), 300);
  });

  it('有歧義時留白', () => {
    assert.equal(amount('便當100元 飲料50元'), null);
    assert.equal(amount('支出 便當 100 85'), null);
    assert.equal(amount('支出 便當'), null);
  });

  it('分類取最長的完整名稱', () => {
    assert.equal(parseLineReceiptText('收入 交通補助款 300元').suggestedCategory, '交通補助款');
    assert.equal(parseLineReceiptText('支出 便當餐費 300元').suggestedCategory, '便當餐費');
    assert.equal(parseLineReceiptText('收入 補助款 300元').suggestedCategory, '補助款');
  });
});
