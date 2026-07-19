// ============================================================
// 據點配置
// 新增據點只需在 SITES 新增一筆，不需要改任何頁面程式碼
// ============================================================

export interface SiteFeatures {
  caregiver?: boolean;
  virtualAttendance?: boolean;
  selfFunded?: boolean;
  healthTracking?: boolean;
  lineNotify?: boolean;
  photoUpload?: boolean;
  driverAutoSend?: boolean;
}

export interface SiteFeeRates {
  DRIVER_PER_TRIP?: number;
  DRIVER_MIN_DAILY?: number;
  ELDER_MEAL?: number;
  LUNCHBOX_COST?: number;
  CAREGIVER_MEAL?: number;
  CAREGIVER_TRANSPORT?: number;
  CAREGIVER_DRIVER?: number;
  SELF_FUNDED_FEE?: number;
  TRANSPORT_NORMAL?: number;
  TRANSPORT_FOREIGN?: number;
}

export interface SiteMealSourceLabels {
  vendorA?: string;
  vendorB?: string;
  selfPurchase?: string;
  other?: string;
}

export interface SiteConfig {
  id: string;
  name: string;
  shortName?: string;
  color: string;
  features?: SiteFeatures;
  feeRates?: SiteFeeRates;
  mealSourceLabels?: SiteMealSourceLabels;
  description?: string;
}

export const DEFAULT_FEE_RATES: Required<SiteFeeRates> = {
  DRIVER_PER_TRIP: 115,
  DRIVER_MIN_DAILY: 0,
  ELDER_MEAL: 40,
  LUNCHBOX_COST: 70,
  CAREGIVER_MEAL: 70,
  CAREGIVER_TRANSPORT: 100,
  CAREGIVER_DRIVER: 100,
  SELF_FUNDED_FEE: 200,
  TRANSPORT_NORMAL: 18,
  TRANSPORT_FOREIGN: 115,
};

export const DEFAULT_FEATURES: Required<SiteFeatures> = {
  caregiver: true,
  virtualAttendance: true,
  selfFunded: true,
  healthTracking: true,
  lineNotify: false,
  photoUpload: true,
  driverAutoSend: false,
};

export const SITES: Record<string, SiteConfig> = {
  sanxing: {
    id: 'sanxing',
    name: '三星樂智據點',
    shortName: '三星',
    color: '#4CAF50',
  },
  luodong: {
    id: 'luodong',
    name: '羅東樂智據點',
    shortName: '羅東',
    color: '#2196F3',
    mealSourceLabels: {
      vendorA: '慈心便當',
      vendorB: '庭香便當',
    },
  },
  dongguashan: {
    id: 'dongguashan',
    name: '冬瓜山樂智據點',
    shortName: '冬瓜山',
    color: '#FF9800',
  },
  jiaoxi: {
    id: 'jiaoxi',
    name: '礁溪樂智據點',
    shortName: '礁溪',
    color: '#9C27B0',
  },
  young: {
    id: 'young',
    name: '年輕型樂智據點',
    shortName: '年輕型',
    color: '#E91E63',
  },
};

export const getSiteConfig = (siteId: string): SiteConfig | undefined => SITES[siteId];

export const getAllSites = (): SiteConfig[] => Object.values(SITES);

export const getSiteFeeRates = (siteId: string): Required<SiteFeeRates> => {
  const site = SITES[siteId];
  return { ...DEFAULT_FEE_RATES, ...(site?.feeRates || {}) };
};

export const getSiteFeatures = (siteId: string): Required<SiteFeatures> => {
  const site = SITES[siteId];
  return { ...DEFAULT_FEATURES, ...(site?.features || {}) };
};

export const getSiteShortName = (siteId: string): string => {
  const site = SITES[siteId];
  return site?.shortName || site?.name || siteId;
};
