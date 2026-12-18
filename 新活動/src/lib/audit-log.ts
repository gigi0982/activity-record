import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import type { SessionUser } from './auth';

export type AuditLogSeverity = 'info' | 'warning' | 'critical';

export type AuditLogInput = {
  action: string;
  siteId?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  user?: SessionUser | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: unknown;
  severity?: AuditLogSeverity;
};

const SENSITIVE_KEY_PATTERN = /(password|secret|token|authorization|cookie|phone|identity|lineUserId|line_user_id|address|birthDate|signature|diagnosis|authSecret)/i;
const REDACTED = '[REDACTED]';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

export function sanitizeAuditMetadata(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (depth > 4) return '[TRUNCATED]';
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => sanitizeAuditMetadata(item, depth + 1));
  if (!isPlainObject(value)) {
    if (typeof value === 'string' && value.length > 500) return `${value.slice(0, 500)}…`;
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SENSITIVE_KEY_PATTERN.test(key) ? REDACTED : sanitizeAuditMetadata(item, depth + 1),
    ])
  );
}

function toPrismaJson(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined) return undefined;
  return value as Prisma.InputJsonValue;
}

export function buildAuditLogData(input: AuditLogInput) {
  return {
    siteId: input.siteId ?? input.user?.siteId ?? null,
    userId: input.user?.id ?? null,
    userName: input.user?.name ?? null,
    userRole: input.user?.role ?? null,
    action: input.action,
    targetType: input.targetType ?? null,
    targetId: input.targetId ?? null,
    ipAddress: input.ipAddress ?? null,
    userAgent: input.userAgent ? input.userAgent.slice(0, 500) : null,
    metadata: input.metadata === undefined ? undefined : sanitizeAuditMetadata(input.metadata),
    severity: input.severity ?? 'info',
  };
}

export async function writeAuditLog(input: AuditLogInput) {
  const data = buildAuditLogData(input);
  try {
    await prisma.auditLog.create({
      data: {
        siteId: data.siteId,
        userId: data.userId,
        userName: data.userName,
        userRole: data.userRole,
        action: data.action,
        targetType: data.targetType,
        targetId: data.targetId,
        ipAddress: data.ipAddress,
        userAgent: data.userAgent,
        metadata: toPrismaJson(data.metadata),
        severity: data.severity,
      },
    });
  } catch (error) {
    console.error('[audit-log] write failed', error);
  }
}
