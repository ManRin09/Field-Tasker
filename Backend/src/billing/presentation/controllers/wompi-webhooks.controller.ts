import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { AllowExpiredSubscription } from '../../../core/decorators/allow-expired-subscription.decorator.js';
import { Public } from '../../../core/decorators/public.decorator.js';
import { SkipTransform } from '../../../core/decorators/skip-transform.decorator.js';
import type { ProcessWompiWebhookResultDto } from '../../application/dto/checkout-intent-response.dto.js';
import { ProcessWompiWebhookUseCase } from '../../application/use-cases/process-wompi-webhook.use-case.js';
import {
  EmailAlreadyRegisteredError,
  InvalidWebhookSignatureError,
} from '../../domain/entities/pending-signup.entity.js';
import { InvalidPlanError } from '../../domain/entities/plan.entity.js';

@AllowExpiredSubscription()
@Controller(['billing/webhooks', 'webhooks'])
export class WompiWebhooksController {
  constructor(
    private readonly processWompiWebhookUseCase: ProcessWompiWebhookUseCase,
  ) {}

  @Public()
  @SkipTransform()
  @Post('wompi')
  @HttpCode(HttpStatus.OK)
  async handleWompiEvent(
    @Body() payload: Record<string, unknown>,
    @Headers('x-event-checksum') headerChecksum?: string,
  ): Promise<ProcessWompiWebhookResultDto> {
    try {
      return await this.processWompiWebhookUseCase.execute({
        payload,
        headerChecksum,
      });
    } catch (error) {
      if (error instanceof InvalidWebhookSignatureError) {
        throw new UnauthorizedException(error.message);
      }
      if (error instanceof EmailAlreadyRegisteredError) {
        throw new ConflictException(error.message);
      }
      if (error instanceof InvalidPlanError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}
