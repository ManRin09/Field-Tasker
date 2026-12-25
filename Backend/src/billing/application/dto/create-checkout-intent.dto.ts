export interface CreateCheckoutIntentDto {
  readonly companyName: string;
  readonly adminName: string;
  readonly email: string;
  readonly phone: string;
  readonly city?: string;
  readonly country?: string;
  readonly location?: string;
  readonly password: string;
  readonly planCode: string;
}
