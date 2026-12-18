import { calcBurdenLevel } from './caregiver-burden';
import { formatSiteAssessmentText, type SiteAssessmentRecord } from './elder-assessment';
import type { CareVisitRecord, CaregiverBurdenScaleRecord, SatisfactionSurveyRecord } from './elder-care';
import type { SiteAssessmentGrade } from './elder-support';

export type FieldPlanningSection = {
  id: string;
  title: string;
  description: string;
  fields: string[];
};

export type ElderProfileSummaryInput = {
  cdrLevel: string | null;
  siteAssessment: SiteAssessmentGrade | null;
  diagnosisCertificateDates: string[];
  careVisitRecords: CareVisitRecord[];
  satisfactionSurveys: SatisfactionSurveyRecord[];
  caregiverBurdenScales: CaregiverBurdenScaleRecord[];
  siteAssessmentRecords?: SiteAssessmentRecord[];
};

export type LatestTrackingItem = {
  date: string;
  label: string;
  score?: number;
  note?: string;
};

export type ElderProfileSummary = {
  latestCdrLevel: string | null;
  latestSiteAssessment: string | null;
  latestDiagnosisCertificateDate: string | null;
  latestCareVisit: LatestTrackingItem | null;
  latestSatisfaction: LatestTrackingItem | null;
  latestCaregiverBurden: LatestTrackingItem | null;
  riskBadges: string[];
};

export function getElderMasterProfileSections(): FieldPlanningSection[] {
  return [
    {
      id: 'basic-info',
      title: '個案主檔',
      description: '新個案建檔時優先完成，後續只維護最新狀態。',
      fields: ['姓名', '個案編號', '收案日期', '性別', '生日', '收案來源', '服務狀態'],
    },
    {
      id: 'family-contact',
      title: '家屬與 LINE 綁定',
      description: '保存緊急聯絡人、主要照顧者與 LINE User ID 綁定狀態。',
      fields: ['主要聯絡人', '關係', '電話', 'LINE User ID', '是否接收通知'],
    },
    {
      id: 'fee-settings',
      title: '服務與收費設定',
      description: '放固定服務資格、交通與費率覆蓋，不放每次評估分數。',
      fields: ['身份別', 'BD03 額度', '餐費', '交通費', '自費活動費', '是否接送'],
    },
    {
      id: 'health-summary',
      title: '目前健康摘要',
      description: '只顯示最新摘要與風險標籤，完整歷程改由據點評估追蹤。',
      fields: ['目前 CDR', '目前 CMS', '目前據點等級', '最新診斷書', '風險標籤'],
    },
  ];
}

export function getAssessmentWorkflowSections(): FieldPlanningSection[] {
  return [
    {
      id: 'assessment-base',
      title: '評估基本資料',
      description: '每次初評、季追蹤、半年追蹤或年度評估都新增一筆。',
      fields: ['評估日期', '評估類型', '評估人員', '追蹤週期', '評估狀態'],
    },
    {
      id: 'medical-documents',
      title: '診斷書與醫療資訊',
      description: '紀錄診斷書日期、補件狀態與回診重點。',
      fields: ['診斷書日期', '診斷名稱', '回診醫院', '下次回診日', '醫療備註'],
    },
    {
      id: 'functional-scales',
      title: '功能量表',
      description: '追蹤 ADL、IADL、CDR、NPIQ 與據點等級的時間序列。',
      fields: ['ADL 分數', 'IADL 分數', 'CDR 分數', 'NPIQ 分數', '據點評估等級'],
    },
    {
      id: 'service-feedback',
      title: '滿意度與服務回饋',
      description: '半年度或年度滿意度、建議事項與改善追蹤。',
      fields: ['滿意度分數', '課程回饋', '餐食回饋', '接送回饋', '改善狀態'],
    },
    {
      id: 'caregiver-burden',
      title: '照顧者負荷與後續處遇',
      description: '保留量表總分、分級與是否需要轉介或喘息服務。',
      fields: ['照顧者', '關係', '負荷總分', '負荷等級', '轉介建議', '下次追蹤日'],
    },
  ];
}

function firstByDate<T>(records: T[], getDate: (record: T) => string): T | null {
  return [...records].sort((a, b) => getDate(b).localeCompare(getDate(a)))[0] ?? null;
}

export function buildElderProfileSummary(input: ElderProfileSummaryInput): ElderProfileSummary {
  const latestCareVisit = firstByDate(input.careVisitRecords, (record) => record.visitedAt);
  const latestSatisfaction = firstByDate(input.satisfactionSurveys, (record) => record.surveyedAt);
  const latestCaregiverBurden = firstByDate(input.caregiverBurdenScales, (record) => record.assessedAt);
  const latestSiteAssessmentRecord = input.siteAssessmentRecords?.[0] ?? null;
  const latestSiteAssessment = latestSiteAssessmentRecord?.grade ?? input.siteAssessment;
  const latestDiagnosisCertificateDate = [...input.diagnosisCertificateDates].sort((a, b) => b.localeCompare(a))[0] ?? null;
  const riskBadges: string[] = [];

  if (Number(input.cdrLevel) >= 2) riskBadges.push('CDR 2+');
  if (latestSiteAssessment === 'C') riskBadges.push('據點 C 級');
  if (!latestDiagnosisCertificateDate) riskBadges.push('缺診斷書');
  if (!latestSatisfaction) riskBadges.push('未填滿意度');
  if (!latestCaregiverBurden) riskBadges.push('未填照顧者負荷');

  if (latestCaregiverBurden) {
    const burdenLevel = calcBurdenLevel(latestCaregiverBurden.score);
    if (latestCaregiverBurden.score > 40) riskBadges.push(`照顧負荷${burdenLevel.level.replace('負擔', '')}`);
  }

  return {
    latestCdrLevel: input.cdrLevel,
    latestSiteAssessment: latestSiteAssessment ? formatSiteAssessmentText(latestSiteAssessment) : null,
    latestDiagnosisCertificateDate,
    latestCareVisit: latestCareVisit
      ? { date: latestCareVisit.visitedAt, label: '關懷訪視', note: latestCareVisit.note }
      : null,
    latestSatisfaction: latestSatisfaction
      ? { date: latestSatisfaction.surveyedAt, label: '滿意度', score: latestSatisfaction.score, note: latestSatisfaction.note }
      : null,
    latestCaregiverBurden: latestCaregiverBurden
      ? {
          date: latestCaregiverBurden.assessedAt,
          label: calcBurdenLevel(latestCaregiverBurden.score).level,
          score: latestCaregiverBurden.score,
          note: latestCaregiverBurden.note,
        }
      : null,
    riskBadges,
  };
}
