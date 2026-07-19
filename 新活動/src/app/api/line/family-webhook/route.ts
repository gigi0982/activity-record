import {
  createLineWebhookHandlers,
  getFamilyLineChannelConfig,
} from '@/lib/line-webhook';

export const runtime = 'nodejs';

const handlers = createLineWebhookHandlers(getFamilyLineChannelConfig);

export const GET = handlers.GET;
export const POST = handlers.POST;
