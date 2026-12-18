import type { SessionUser } from './auth';

const compact = (value: string) => value.replace(/[\s\p{P}]/gu, '');

const HONORIFIC = '阿公|阿嬤|阿嬷|阿媽|爺爺|奶奶|外公|外婆|阿伯|伯伯|伯母|阿姨|叔叔|爸爸|媽媽|父親|母親|先生|女士|小姐';
const LEADING = new RegExp(`^(?:我的?|長輩|長者|姓名|名字|是|叫|為|${HONORIFIC})+`);
const TRAILING = new RegExp(`(?:${HONORIFIC})+$`);

/**
 * 家屬登記沒有指定據點。總管理員看得到全部；其他帳號只看得到、也只能受理
 * 「填寫的長輩姓名就是本據點某位在案長者」的申請：去掉標點、稱謂與開頭的「長輩是」之後整串相同。
 * 不做部分比對（有「林美麗」的據點不能看到「陳林美麗」的家屬）；認不出的寫法交給總管理員。
 */
export function canHandlePendingRegistration(role: SessionUser['role'], hint: string | null, elderNames: string[]) {
  if (role === 'superAdmin') return true;
  const text = compact(hint ?? '');
  if (!text) return false;
  const spoken = [text, text.replace(LEADING, '').replace(TRAILING, '')];
  return elderNames.map(compact).some((name) => name !== '' && spoken.includes(name));
}
