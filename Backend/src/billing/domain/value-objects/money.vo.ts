export type CurrencyCode = 'COP' | 'USD';

export class Money {
  private constructor(
    public readonly amountInCents: number,
    public readonly currency: CurrencyCode,
  ) {}

  static fromCents(
    amountInCents: number,
    currency: CurrencyCode = 'COP',
  ): Money {
    if (!Number.isInteger(amountInCents) || amountInCents <= 0) {
      throw new Error('Money amountInCents must be a positive integer.');
    }

    const normalized = currency.trim().toUpperCase() as CurrencyCode;
    if (normalized !== 'COP' && normalized !== 'USD') {
      throw new Error(`Unsupported currency: ${currency}`);
    }

    return new Money(amountInCents, normalized);
  }

  toMajorUnits(): number {
    return this.amountInCents / 100;
  }

  equals(other: Money): boolean {
    return (
      this.amountInCents === other.amountInCents &&
      this.currency === other.currency
    );
  }
}
