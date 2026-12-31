import { SetMetadata } from '@nestjs/common';

export const ALLOW_EXPIRED_SUBSCRIPTION_KEY = 'allowExpiredSubscription';

/**
 * Marks a controller or route handler as accessible even when the tenant's
 * subscription is expired/unpaid (e.g. auth, billing/renewal, status, webhooks).
 */
export const AllowExpiredSubscription = () =>
  SetMetadata(ALLOW_EXPIRED_SUBSCRIPTION_KEY, true);
