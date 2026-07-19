import {
  createLineWebhookHandlers,
  getAccountingLineChannelConfig,
} from '@/lib/line-webhook';

export const runtime = 'nodejs';

const handlers = createLineWebhookHandlers(getAccountingLineChannelConfig);

export const GET = handlers.GET;
export const POST = handlers.POST;
