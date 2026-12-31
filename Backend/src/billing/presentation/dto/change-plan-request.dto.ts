import { Transform } from 'class-transformer';
import { IsIn, IsString } from 'class-validator';
import type { BillingPlanCode } from '../../domain/constants/plan-limits.js';

const PLAN_CODE_ALIASES: Readonly<Record<string, BillingPlanCode>> = {
  BASIC: 'BASIC',
  BASICO: 'BASIC',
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
  @IsIn(['BASIC', 'PRO', 'PRO_PLUS'], {
    message: 'El plan seleccionado debe ser BASIC, PRO o PRO_PLUS.',
  })
  targetPlan!: BillingPlanCode;
}
