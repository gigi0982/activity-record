import type { SessionUser } from './auth';

export const ALL_EXPENSE_CATEGORIES = [
  '薪資',
  '房租',
  '水電',
  '材料',
  '便當餐費',
  '便當',
  '交通',
  '清潔',
  '維修',
  '零用金',
  '雜支',
] as const;

export const SITE_EXPENSE_CATEGORIES = ['零用金'] as const;

export function canManageAllExpenseCategories(role: SessionUser['role']) {
  return role === 'superAdmin' || role === 'financeAdmin';
}

export function getVisibleExpenseCategories(role: SessionUser['role']) {
  return canManageAllExpenseCategories(role) ? [...ALL_EXPENSE_CATEGORIES] : [...SITE_EXPENSE_CATEGORIES];
}

export function canAccessExpenseCategory(role: SessionUser['role'], category: string) {
  return getVisibleExpenseCategories(role).includes(category as (typeof ALL_EXPENSE_CATEGORIES)[number]);
}

// 收入分類與支出分類是兩套：先前權限只檢查支出清單，導致據點帳號選任何收入分類都被拒絕。
export const ALL_INCOME_CATEGORIES = [
  '長照補助',
  '社會局',
  '自籌款',
  '家屬繳費',
  '其他收入',
  '零用金',
] as const;

// 據點主管負責現場收費，需要能登記收入；一般人員維持只能登記零用金。
export const STAFF_INCOME_CATEGORIES = ['零用金'] as const;

export function getVisibleIncomeCategories(role: SessionUser['role']) {
  return role === 'staff' ? [...STAFF_INCOME_CATEGORIES] : [...ALL_INCOME_CATEGORIES];
}

export function canAccessIncomeCategory(role: SessionUser['role'], category: string) {
  return getVisibleIncomeCategories(role).includes(category as (typeof ALL_INCOME_CATEGORIES)[number]);
}
