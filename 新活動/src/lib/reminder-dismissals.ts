import { createHash } from 'node:crypto';

export function buildReminderKey(kind: string, ...parts: string[]) {
  const fingerprint = createHash('sha256').update(parts.join('\u001f')).digest('hex').slice(0, 32);
  return `${kind}:${fingerprint}`;
}

export function isValidReminderKey(value: string) {
  return /^[a-z]+(?:-[a-z]+)*:[a-f0-9]{32}$/.test(value);
}
