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
    assert.equal(amount('支出 材料 共3梯，金額300元'), 300); // 沒認得的單位：看明寫的金額
    assert.equal(amount('支出 材料 共300支出'), 300);
  });

  it('下一行開頭的字不能讓合計被當成數量', () => {
    for (const note of ['筆記本每本50元', '人事費50元', '項目：影印50元', '包子每個15元', '支援活動用']) {
      assert.equal(amount(`支出 材料 合計300\n${note}`), 300, note);
    }
    assert.equal(amount('支出 材料 共300\n瓶裝水每瓶10元'), 300);
  });

  it('單價、找零、電話、統編不是金額', () => {
    for (const note of ['付1000找700', '付1000元找700元', '找零700', '電話0912345678', '0912-345-678', '統編12345678']) {
      assert.equal(amount(`支出 材料 合計300元 ${note}`), 300, note);
    }
    assert.equal(amount('支出 便當 每份100元'), null);
    assert.equal(amount('支出 便當 共3份 每份100元'), null);
    assert.equal(amount('支出 材料 實付1000找700'), null);
    assert.equal(amount('支出 水電 電話 800元'), 800); // 電話費，不是號碼
  });

  it('實付優先於原價', () => {
    assert.equal(amount('支出 便當餐費 原價100元，實付80元'), 80);
    assert.equal(amount('支出 材料 合計300 實付280'), 280);
    assert.equal(amount('支出 材料 合計300 實付1000'), null); // 比合計多，多半是收付現金
  });

  it('沒認得的單位不能蓋過明寫的金額', () => {
    assert.equal(amount('支出 材料 影印共100頁，金額50元'), 50);
    assert.equal(amount('支出 材料 影印共200張 100元'), 100);
    assert.equal(amount('支出 材料 共300便當'), null);
    assert.equal(amount('支出 材料 合計300筆記本 另50元'), null);
  });

  it('合計後面接別的字，只能是正確金額或留白', () => {
    const notes = ['筆記本每本50元', '人事費50元', '項目：影印50元', '包子每個15元', '瓶裝水10元', '支援活動用', '付1000找700', '電話0912345678', '另付訂金50元'];
    for (const word of ['合計', '總計', '總金額', '共計', '共', '總共']) {
      for (const gap of ['\n', ' ', '', '，']) {
        // 「共300人…」緊接認得的單位就是數量，不在此列。
        if (!gap && /^總?共$/.test(word)) continue;
        for (const note of notes) {
          const text = `支出 材料 ${word}300${gap}${note}`;
          const result = amount(text);
          assert.ok(result === 300 || result === null, `${JSON.stringify(text)} → ${result}`);
          if (gap === '\n' || gap === '，') assert.equal(result, 300, JSON.stringify(text));
        }
      }
    }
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

  // 解析在記帳白名單檢查之前執行，任何人都能傳訊息：一長串空白不能讓比對耗時隨長度三次方成長（5000 字曾卡約 20 秒）。
  it('一長串空白或換行不會讓解析卡住', () => {
    const words = ['單價', '每份', '每一本', '合計', '總共', '實付', '付100元', '收現金', '共計 金額'];
    for (const filler of [' ', '\n', ' \n']) {
      const started = Date.now();
      for (const word of words) {
        const long = parseLineReceiptText(`支出 材料 ${word}${filler.repeat(2500)}x`);
        assert.deepEqual(long, parseLineReceiptText(`支出 材料 ${word}${filler}x`));
      }
      assert.ok(Date.now() - started < 1000, `${JSON.stringify(filler)} 耗時 ${Date.now() - started} ms`);
    }
    assert.equal(amount('支出 材料 單價   50元，合計   300元'), 300);
  });
});
