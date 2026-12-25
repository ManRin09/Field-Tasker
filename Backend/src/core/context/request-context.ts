import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContextStore {
  readonly requestId: string;
}

export const requestContextStorage =
  new AsyncLocalStorage<RequestContextStore>();

export function getCurrentRequestId(): string | null {
  return requestContextStorage.getStore()?.requestId ?? null;
}
