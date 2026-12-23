import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../shared/prisma/prisma.service.js';
import type {
  RecordWebhookEventInput,
  WebhookEventStorePort,
} from '../../domain/ports/webhook-event.store.port.js';

@Injectable()
export class PrismaWebhookEventStore implements WebhookEventStorePort {
  constructor(private readonly prisma: PrismaService) {}

  async hasBeenProcessed(eventId: string): Promise<boolean> {
    const existing = await this.prisma.webhookEvent.findUnique({
      where: { eventId },
      select: { id: true },
    });

    return existing !== null;
  }

  async recordProcessed(event: RecordWebhookEventInput): Promise<void> {
    await this.prisma.webhookEvent.upsert({
      where: { eventId: event.eventId },
      create: {
        eventId: event.eventId,
        eventType: event.eventType,
        payload: event.payload as Prisma.InputJsonValue,
      },
      update: {},
    });
  }
}
