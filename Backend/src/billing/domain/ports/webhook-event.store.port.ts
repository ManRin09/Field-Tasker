export const WEBHOOK_EVENT_STORE_PORT = Symbol('WEBHOOK_EVENT_STORE_PORT');

export interface RecordWebhookEventInput {
  readonly eventId: string;
  readonly provider: string;
  readonly eventType: string;
  readonly reference: string | null;
  readonly status: string;
  readonly payload: Record<string, unknown>;
}

export interface WebhookEventStorePort {
  hasBeenProcessed(eventId: string): Promise<boolean>;
  recordProcessed(event: RecordWebhookEventInput): Promise<void>;
}
