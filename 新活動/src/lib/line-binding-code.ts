import type { Prisma } from '@prisma/client';

export const LINE_BINDING_CODE_LENGTH = 6;

/** 同一個 LINE 帳號的綁定寫入排隊：手動新增、受理申請、綁定碼同時發生時不會各建一列。要在交易裡呼叫。 */
export async function lockLineBinding(tx: Prisma.TransactionClient, lineUserId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`line-binding:${lineUserId}`}))`;
}

// 6 碼數字綁定碼，方便家屬在 LINE 對話框直接輸入；不用容易混淆的英數混排。
export function generateLineBindingCode(): string {
  let code = '';
  for (let i = 0; i < LINE_BINDING_CODE_LENGTH; i++) {
    code += Math.floor(Math.random() * 10);
  }
  return code;
}

// 家屬輸入時可能夾雜空白或破折號（例如「482-913」），寬鬆解析後仍要求剛好 6 碼數字，
// 避免誤把長輩姓名、活動代碼等其他訊息當成綁定碼處理。
export function parseLineBindingCodeInput(text: string | null | undefined): string | null {
  if (!text) return null;
  const normalized = text.replace(/[\s-]/g, '');
  return /^\d{6}$/.test(normalized) ? normalized : null;
}
