import { SubmitButton } from '@/components/SubmitButton';
import { dismissReminder } from './notice-actions';

export function ReminderActions({ siteId, reminderKey }: { siteId: string; reminderKey: string }) {
  return (
    <div className="flex flex-wrap gap-2 border-t border-black/5 px-3 py-2">
      <form action={dismissReminder.bind(null, siteId, reminderKey, 'later')}>
        <SubmitButton
          pendingText="處理中…"
          className="min-h-10 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-60"
        >
          明天再提醒
        </SubmitButton>
      </form>
      <form action={dismissReminder.bind(null, siteId, reminderKey, 'acknowledge')}>
        <SubmitButton
          pendingText="處理中…"
          className="min-h-10 rounded-lg bg-gray-700 px-3 py-2 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-60"
        >
          已知悉
        </SubmitButton>
      </form>
    </div>
  );
}
