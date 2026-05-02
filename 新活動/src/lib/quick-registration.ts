export const QUICK_AUTO_CREATED_BY = '快速登記';
export const QUICK_AUTO_DRIVER_NOTE = '快速登記自動帶入';
export const AM_LABEL = '上午';
export const PM_LABEL = '下午';

export type QuickMarkerKind =
  | 'meal'
  | 'caregiverMeal'
  | 'selfAM'
  | 'selfPM'
  | 'pickup'
  | 'dropoff'
  | 'caregiverPickup'
  | 'caregiverDropoff';

export type QuickSlotStatus = 'regular' | 'unpaid' | 'pending';

const QUICK_PARTICIPANT_STATUS_PATTERN = /\[quickStatus:(regular|unpaid|pending)\]/g;

export function quickMarker(elderId: string, kind: QuickMarkerKind) {
  return `[quick:${elderId}:${kind}]`;
}

export function hasQuickMarker(
  description: string | null | undefined,
  elderId: string,
  kind: QuickMarkerKind
) {
  return description?.includes(quickMarker(elderId, kind)) ?? false;
}

export function isQuickElderTransportTrip(
  notes: string | null | undefined,
  elderId: string,
  direction: 'pickup' | 'dropoff'
) {
  const kind = direction === 'pickup' ? 'pickup' : 'dropoff';
  return (
    hasQuickMarker(notes, elderId, kind) ||
    (!notes?.includes('[quick:') && !notes?.includes('外傭'))
  );
}

export function quickParticipantStatusMarker(status: QuickSlotStatus) {
  return `[quickStatus:${status}]`;
}

export function getQuickParticipantStatus(notes: string | null | undefined): QuickSlotStatus | null {
  const match = notes?.match(/\[quickStatus:(regular|unpaid|pending)\]/);
  return match ? (match[1] as QuickSlotStatus) : null;
}

export function withQuickParticipantStatus(
  notes: string | null | undefined,
  status: QuickSlotStatus
) {
  const cleaned = (notes || '').replace(QUICK_PARTICIPANT_STATUS_PATTERN, '').trim();
  if (status === 'regular') return cleaned || null;
  return `${cleaned ? `${cleaned} ` : ''}${quickParticipantStatusMarker(status)}`;
}
