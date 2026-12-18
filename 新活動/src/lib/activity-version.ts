import { createHash } from 'node:crypto';

type VersionedActivity = {
  date: Date;
  time: string | null;
  topic: string;
  activityName: string | null;
  purposes: string[];
  leader: string | null;
  coLeader: string | null;
  recorder: string | null;
  materials: string | null;
  notes: string | null;
  photos: string[];
  participants: {
    elderId: string;
    focusScore: number | null;
    interactionScore: number | null;
    attentionScore: number | null;
    level: string | null;
    notes: string | null;
  }[];
};

/** 活動內容（含參與者）的指紋。只改參與者不會動到 activities.updated_at，所以用內容比對。 */
export function activityVersion(activity: VersionedActivity) {
  const participants = activity.participants
    .map((p) => [p.elderId, p.focusScore, p.interactionScore, p.attentionScore, p.level, p.notes])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const content = [
    activity.date.toISOString().slice(0, 10),
    activity.time,
    activity.topic,
    activity.activityName,
    activity.purposes,
    activity.leader,
    activity.coLeader,
    activity.recorder,
    activity.materials,
    activity.notes,
    activity.photos,
    participants,
  ];
  return createHash('sha256').update(JSON.stringify(content)).digest('base64url');
}
