import { getQuickMealSourceLabels, type QuickMealSourceLabels } from './quick-registration';

export type MealVendorKind = 'elder' | 'caregiver';

export const MEAL_VENDOR_KINDS: MealVendorKind[] = ['elder', 'caregiver'];

export const MEAL_VENDOR_KIND_LABELS: Record<MealVendorKind, string> = {
  elder: '長餐廠商',
  caregiver: '外餐廠商',
};

export type MealVendorOption = { id: string; name: string };

export function isMealVendorKind(value: string): value is MealVendorKind {
  return value === 'elder' || value === 'caregiver';
}

export function toMealSourceLabelMap(vendors: MealVendorOption[]): Record<string, string> {
  return Object.fromEntries(vendors.map((vendor) => [vendor.id, vendor.name]));
}

// 快速登記下拉選單用:某一種類(長餐/外餐)目前啟用中的廠商,加上固定的據點自購/其他。
//
// 還沒在「廠商管理」建立名單的據點，沿用原本寫在據點設定裡的廠商(羅東的慈心/庭香、
// 其餘據點的 A/B 便當)。否則升級後選單會突然只剩「據點自購/其他」，現場無法照舊登記，
// 歷史紀錄的來源也會對不起來。一旦建立了正式名單，就以名單為準。
export function buildQuickMealSourceLabels(
  activeVendors: MealVendorOption[],
  siteId?: string
): QuickMealSourceLabels {
  const legacy = getQuickMealSourceLabels(siteId);
  const configured = toMealSourceLabelMap(activeVendors);
  const hasConfiguredVendors = Object.keys(configured).length > 0;

  return {
    ...(hasConfiguredVendors
      ? configured
      : { vendorA: legacy.vendorA, vendorB: legacy.vendorB }),
    selfPurchase: legacy.selfPurchase,
    other: legacy.other,
  };
}

// 餐費核對(月結報表)用:合併歷史 vendorA/vendorB 標籤與長餐+外餐(含已停用)全部廠商,
// 確保舊資料與新廠商的來源都能還原出正確名稱,而不是顯示 undefined。
export function buildReconciliationMealSourceLabels(
  allVendors: MealVendorOption[],
  siteId?: string
): QuickMealSourceLabels {
  return {
    ...getQuickMealSourceLabels(siteId),
    ...toMealSourceLabelMap(allVendors),
  };
}
