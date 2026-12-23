export interface PricingPlan {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string;
  readonly badge?: string;
  readonly highlighted: boolean;
  readonly ctaLabel: string;
  readonly features: readonly string[];
  readonly monthlyPrice: number;
  readonly monthlyBillingNote: string;
}
