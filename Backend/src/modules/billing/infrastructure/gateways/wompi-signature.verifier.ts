import { createHash, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';

@Injectable()
export class WompiSignatureVerifier {
  generateIntegritySignature(
    reference: string,
    amountInCents: number,
    currency: string,
    integritySecret: string,
  ): string {
    const raw = `${reference}${amountInCents}${currency}${integritySecret}`;
    return createHash('sha256').update(raw, 'utf8').digest('hex');
  }

  verifyWebhookEvent(
    payload: Record<string, unknown>,
    eventsSecret: string,
    headerChecksum?: string,
  ): boolean {
    if (!eventsSecret) {
      return false;
    }

    const signature = this.asRecord(payload['signature']);
    const data = this.asRecord(payload['data']);
    const rawTimestamp = payload['timestamp'];

    if (
      !signature ||
      !data ||
      (typeof rawTimestamp !== 'number' && typeof rawTimestamp !== 'string')
    ) {
      return false;
    }

    const properties = signature['properties'];
    const bodyChecksum = signature['checksum'];

    if (
      !Array.isArray(properties) ||
      properties.length === 0 ||
      !properties.every(
        (prop): prop is string => typeof prop === 'string' && prop.length > 0,
      ) ||
      typeof bodyChecksum !== 'string' ||
      bodyChecksum.trim().length === 0
    ) {
      return false;
    }

    const concatenatedValues: string[] = [];
    for (const propertyPath of properties) {
      const value = this.resolveNestedProperty(data, propertyPath);
      if (
        typeof value !== 'string' &&
        typeof value !== 'number' &&
        typeof value !== 'boolean'
      ) {
        return false;
      }
      concatenatedValues.push(String(value));
    }

    const rawToHash = `${concatenatedValues.join('')}${String(rawTimestamp)}${eventsSecret}`;
    const expectedChecksum = createHash('sha256')
      .update(rawToHash, 'utf8')
      .digest('hex');

    if (!this.safeHexEquals(expectedChecksum, bodyChecksum)) {
      return false;
    }

    if (
      typeof headerChecksum === 'string' &&
      headerChecksum.trim().length > 0
    ) {
      return this.safeHexEquals(expectedChecksum, headerChecksum);
    }

    return true;
  }

  private resolveNestedProperty(
    root: Record<string, unknown>,
    path: string,
  ): unknown {
    return path.split('.').reduce<unknown>((current, key) => {
      const record = this.asRecord(current);
      if (!record) {
        return undefined;
      }
      return record[key];
    }, root);
  }

  private safeHexEquals(expected: string, received: string): boolean {
    const a = Buffer.from(expected.trim().toLowerCase(), 'utf8');
    const b = Buffer.from(received.trim().toLowerCase(), 'utf8');
    if (a.length !== b.length) {
      return false;
    }
    return timingSafeEqual(a, b);
  }

  private asRecord(value: unknown): Record<string, unknown> | null {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return null;
  }
}
