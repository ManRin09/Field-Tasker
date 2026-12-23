export type PasswordStrengthLevel = 'empty' | 'basic' | 'medium' | 'high';

export interface PasswordStrengthState {
  readonly level: PasswordStrengthLevel;
  readonly activeBars: number;
  readonly label: string;
}

export interface RegisterAccountPayload {
  readonly companyName: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly location: string;
  readonly password: string;
  readonly registerAsTechnician: boolean;
  readonly acceptTerms: boolean;
  readonly planSlug: string | null;
}
