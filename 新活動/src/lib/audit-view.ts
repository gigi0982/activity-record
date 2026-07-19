export const AUDIT_SEVERITIES = ['info', 'warning', 'critical'] as const;

export type AuditSeverity = (typeof AUDIT_SEVERITIES)[number];

export function normalizeAuditFilters(
  siteId: string | undefined,
  severity: string | undefined,
  validSiteIds: Set<string>
): { siteId: string; severity: AuditSeverity | '' } {
  const normalizedSiteId = typeof siteId === 'string' && validSiteIds.has(siteId) ? siteId : '';
  const normalizedSeverity = AUDIT_SEVERITIES.includes(severity as AuditSeverity) ? (severity as AuditSeverity) : '';

  return { siteId: normalizedSiteId, severity: normalizedSeverity };
}

export function formatAuditMetadataPreview(metadata: unknown) {
  if (metadata === null || metadata === undefined) return '';

  const text =
    typeof metadata === 'string'
      ? metadata
      : JSON.stringify(metadata, null, 2);

  return text.length > 220 ? `${text.slice(0, 220)}…` : text;
}
