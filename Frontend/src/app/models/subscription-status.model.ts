export interface SubscriptionStatus {
  readonly planCode: 'BASIC' | 'PRO' | 'PRO_PLUS' | null;
  readonly planName: string | null;
  readonly status: 'ACTIVE' | 'PAST_DUE' | 'CANCELED' | 'EXPIRED' | 'NONE';
  readonly expiresAt: string | null;
  readonly daysRemaining: number | null;
  readonly isExpiringSoon: boolean;
  readonly isExpired: boolean;
}

export function formatSubscriptionExpiryDate(
  isoDate: string | null,
  timeZone = 'America/Bogota',
): string {
  if (!isoDate) {
    return '';
  }

  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }

  try {
    return new Intl.DateTimeFormat('es-CO', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone,
    }).format(parsed);
  } catch {
    return new Intl.DateTimeFormat('es-CO', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(parsed);
  }
}

export function buildSubscriptionExpiryMessage(status: SubscriptionStatus): string | null {
  if (!status.expiresAt && !status.isExpired) {
    return null;
  }

  const formattedDate = formatSubscriptionExpiryDate(status.expiresAt);

  if (status.isExpired) {
    if (formattedDate) {
      return status.planName
        ? `Tu suscripción del plan ${status.planName} expiró el ${formattedDate}. Renuévala para evitar interrupciones.`
        : `Tu suscripción expiró el ${formattedDate}. Renuévala para evitar interrupciones.`;
    }
    return 'Tu suscripción ha expirado. Renuévala para restablecer el acceso completo.';
  }

  if (status.isExpiringSoon && status.daysRemaining !== null) {
    switch (status.daysRemaining) {
      case 3:
        return `Tu suscripción vence en 3 días (el ${formattedDate}). Renuévala para evitar interrupciones.`;
      case 2:
        return `Tu suscripción vence en 2 días (el ${formattedDate}).`;
      case 1:
        return `Tu suscripción vence mañana (${formattedDate}).`;
      case 0:
        return 'Tu suscripción vence hoy.';
      default:
        if (status.daysRemaining >= 0) {
          return `Tu suscripción vence en ${status.daysRemaining} días (el ${formattedDate}). Renuévala para evitar interrupciones.`;
        }
        return null;
    }
  }

  return null;
}

export function buildDismissalSignature(
  tenantId: string | null,
  status: SubscriptionStatus,
): string {
  const stateToken = status.isExpired ? 'expired' : `day-${status.daysRemaining}`;
  return `${tenantId ?? 'anon'}:${stateToken}:${status.expiresAt ?? 'none'}`;
}
