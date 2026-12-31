import { Money } from '../value-objects/money.vo.js';

export type PlanCode = 'lite' | 'pro' | 'pro-plus';

export interface PlanProps {
  readonly code: PlanCode;
  readonly name: string;
  readonly price: Money;
  readonly storageBaseGb: number;
  readonly maxTechnicians: number | null;
  readonly billingPeriodDays: number;
}

export class InvalidPlanError extends Error {
  constructor(planCode: string) {
    super(`El plan "${planCode}" no es válido.`);
    this.name = 'InvalidPlanError';
  }
}

export class Plan {
  public readonly code: PlanCode;
  public readonly name: string;
  public readonly price: Money;
  public readonly storageBaseGb: number;
  public readonly maxTechnicians: number | null;
  public readonly billingPeriodDays: number;

  private constructor(props: PlanProps) {
    this.code = props.code;
    this.name = props.name;
    this.price = props.price;
    this.storageBaseGb = props.storageBaseGb;
    this.maxTechnicians = props.maxTechnicians;
    this.billingPeriodDays = props.billingPeriodDays;
  }

  private static readonly CATALOG: Readonly<Record<PlanCode, PlanProps>> = {
    lite: {
      code: 'lite',
      name: 'Lite',
      price: Money.fromCents(8_000_000, 'COP'),
      storageBaseGb: 10,
      maxTechnicians: 5,
      billingPeriodDays: 30,
    },
    pro: {
      code: 'pro',
      name: 'Pro',
      price: Money.fromCents(24_000_000, 'COP'),
      storageBaseGb: 50,
      maxTechnicians: 20,
      billingPeriodDays: 30,
    },
    'pro-plus': {
      code: 'pro-plus',
      name: 'Pro Plus',
      price: Money.fromCents(48_000_000, 'COP'),
      storageBaseGb: 150,
      maxTechnicians: null,
      billingPeriodDays: 30,
    },
  };

  private static readonly ALIASES: Readonly<Record<string, PlanCode>> = {
    lite: 'lite',
    basico: 'lite',
    basic: 'lite',
    pro: 'pro',
    'pro-plus': 'pro-plus',
    pro_plus: 'pro-plus',
  };

  static fromCode(rawCode: string): Plan {
    const normalizedKey = rawCode.trim().toLowerCase().replace(/_/g, '-');
    const canonicalCode = Plan.ALIASES[normalizedKey];
    if (!canonicalCode) {
      throw new InvalidPlanError(rawCode);
    }
    return new Plan(Plan.CATALOG[canonicalCode]);
  }
}
