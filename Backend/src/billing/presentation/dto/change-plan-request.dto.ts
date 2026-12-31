import { Transform } from 'class-transformer';
import { IsIn, IsString } from 'class-validator';
import type { BillingPlanCode } from '../../domain/constants/plan-limits.js';

const PLAN_CODE_ALIASES: Readonly<Record<string, BillingPlanCode>> = {
  LITE: 'LITE',
  BASIC: 'LITE',
  BASICO: 'LITE',
  PRO: 'PRO',
  PRO_PLUS: 'PRO_PLUS',
  'PRO-PLUS': 'PRO_PLUS',
};

function normalizePlanInput(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const key = value.trim().toUpperCase();
  return PLAN_CODE_ALIASES[key] ?? value.trim().toUpperCase();
}

export class ChangePlanRequestDto {
  @Transform(({ value }: { value: unknown }) => normalizePlanInput(value))
  @IsString()
  @IsIn(['LITE', 'PRO', 'PRO_PLUS'], {
    message: 'El plan seleccionado debe ser LITE, PRO o PRO_PLUS.',
  })
  targetPlan!: BillingPlanCode;
}
