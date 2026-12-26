import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';
import { CreateCheckoutIntentUseCase } from '../application/use-cases/create-checkout-intent.use-case.js';
import { GetCheckoutStatusUseCase } from '../application/use-cases/get-checkout-status.use-case.js';
import { ProcessWompiWebhookUseCase } from '../application/use-cases/process-wompi-webhook.use-case.js';
import {
  EmailAlreadyRegisteredError,
  InvalidWebhookSignatureError,
  PendingSignup,
  PendingSignupReferenceConflictError,
} from '../domain/entities/pending-signup.entity.js';
import type { AccountActivationPort } from '../domain/ports/account-activation.port.js';
import type { PaymentGatewayPort } from '../domain/ports/payment-gateway.port.js';
import type { PendingSignupRepositoryPort } from '../domain/ports/pending-signup.repository.port.js';
import type { WebhookEventStorePort } from '../domain/ports/webhook-event.store.port.js';
import { WompiHttpGateway } from '../infrastructure/gateways/wompi-http.gateway.js';
import { WompiSignatureVerifier } from '../infrastructure/gateways/wompi-signature.verifier.js';

const TEST_EVENTS_SECRET = 'test_events_secret_fieldtasker';
const TEST_INTEGRITY_SECRET = 'test_integrity_secret_fieldtasker';

function buildSignedWebhookPayload(
  overrides: Partial<{
    id: string;
    reference: string;
    status: string;
    amountInCents: number;
    currency: string;
    timestamp: number;
    secret: string;
  }> = {},
): { payload: Record<string, unknown>; checksum: string } {
  const txId = overrides.id ?? 'tx-wompi-001';
  const reference = overrides.reference ?? 'FT-1700000000-ABCDEF';
  const status = overrides.status ?? 'APPROVED';
  const amountInCents = overrides.amountInCents ?? 24000000;
  const currency = overrides.currency ?? 'COP';
  const timestamp = overrides.timestamp ?? 1700000123;
  const secret = overrides.secret ?? TEST_EVENTS_SECRET;

  const raw = `${txId}${status}${amountInCents}${timestamp}${secret}`;
  const checksum = createHash('sha256').update(raw, 'utf8').digest('hex');

  return {
    checksum,
    payload: {
      event: 'transaction.updated',
      timestamp,
      data: {
        transaction: {
          id: txId,
          reference,
          status,
          amount_in_cents: amountInCents,
          currency,
          payment_method_type: 'CARD',
        },
      },
      signature: {
        properties: [
          'transaction.id',
          'transaction.status',
          'transaction.amount_in_cents',
        ],
        checksum,
      },
    },
  };
}

function createPendingSignup(
  overrides: Partial<{
    reference: string;
    amountInCents: number;
    currency: string;
  }> = {},
): PendingSignup {
  return PendingSignup.createNew({
    reference: overrides.reference ?? 'FT-1700000000-ABCDEF',
    companyName: 'Instalaciones CCTV S.A.S.',
    adminName: 'Carlos Mendoza',
    email: 'carlos@cctv.co',
    phone: '+573001112233',
    location: 'Medellín, Colombia',
    passwordHash: 'hashed:Secret123!',
    planCode: 'PRO',
    amountInCents: overrides.amountInCents ?? 24000000,
    currency: overrides.currency ?? 'COP',
    ttlMinutes: 60,
  });
}

describe('WompiSignatureVerifier', () => {
  const verifier = new WompiSignatureVerifier();

  it('computes SHA-256 checkout integrity signature', () => {
    const signature = verifier.generateIntegritySignature(
      'FT-REF-001',
      8000000,
      'COP',
      TEST_INTEGRITY_SECRET,
    );
    const expected = createHash('sha256')
      .update(`FT-REF-0018000000COP${TEST_INTEGRITY_SECRET}`, 'utf8')
      .digest('hex');

    expect(signature).toBe(expected);
  });

  it('validates authentic Wompi webhook checksum and rejects tampered payloads', () => {
    const { payload, checksum } = buildSignedWebhookPayload();

    expect(
      verifier.verifyWebhookEvent(payload, TEST_EVENTS_SECRET, checksum),
    ).toBe(true);

    expect(
      verifier.verifyWebhookEvent(
        payload,
        TEST_EVENTS_SECRET,
        '0000000000000000000000000000000000000000000000000000000000000000',
      ),
    ).toBe(false);

    expect(
      verifier.verifyWebhookEvent(payload, 'wrong_events_secret', checksum),
    ).toBe(false);
  });
});

describe('ProcessWompiWebhookUseCase', () => {
  const verifier = new WompiSignatureVerifier();

  function createGateway(): PaymentGatewayPort {
    return {
      createCheckoutPayload: vi.fn(),
      fetchTransactionById: vi.fn(),
      verifyWebhookSignature: vi.fn(({ payload, headerChecksum }) =>
        verifier.verifyWebhookEvent(payload, TEST_EVENTS_SECRET, headerChecksum),
      ),
    };
  }

  it('rejects webhooks with invalid signature without side effects', async () => {
    const { payload } = buildSignedWebhookPayload({ secret: 'invalid_secret' });
    const activateFromApprovedPayment = vi.fn();
    const recordProcessed = vi.fn();
    const pendingRepo: PendingSignupRepositoryPort = {
      existsActiveUserByEmail: vi.fn(),
      create: vi.fn(),
      findByReference: vi.fn(),
      markFailed: vi.fn(),
    };
    const activation: AccountActivationPort = {
      activateFromApprovedPayment,
    };
    const eventStore: WebhookEventStorePort = {
      hasBeenProcessed: vi.fn(),
      recordProcessed,
    };

    const useCase = new ProcessWompiWebhookUseCase(
      createGateway(),
      pendingRepo,
      activation,
      eventStore,
    );

    await expect(useCase.execute({ payload })).rejects.toBeInstanceOf(
      InvalidWebhookSignatureError,
    );
    expect(activateFromApprovedPayment).not.toHaveBeenCalled();
    expect(recordProcessed).not.toHaveBeenCalled();
  });

  it('enforces webhook idempotency when eventId was already processed', async () => {
    const { payload, checksum } = buildSignedWebhookPayload();
    const findByReference = vi.fn();
    const activateFromApprovedPayment = vi.fn();
    const pendingRepo: PendingSignupRepositoryPort = {
      existsActiveUserByEmail: vi.fn(),
      create: vi.fn(),
      findByReference,
      markFailed: vi.fn(),
    };
    const activation: AccountActivationPort = {
      activateFromApprovedPayment,
    };
    const eventStore: WebhookEventStorePort = {
      hasBeenProcessed: vi.fn().mockResolvedValue(true),
      recordProcessed: vi.fn(),
    };

    const useCase = new ProcessWompiWebhookUseCase(
      createGateway(),
      pendingRepo,
      activation,
      eventStore,
    );

    const result = await useCase.execute({
      payload,
      headerChecksum: checksum,
    });

    expect(result).toEqual({
      received: true,
      duplicated: true,
      action: 'IGNORED',
      reference: 'FT-1700000000-ABCDEF',
      status: 'APPROVED',
    });
    expect(findByReference).not.toHaveBeenCalled();
    expect(activateFromApprovedPayment).not.toHaveBeenCalled();
  });

  it('activates tenant, admin user, and subscription on APPROVED payment', async () => {
    const { payload, checksum } = buildSignedWebhookPayload({
      status: 'APPROVED',
      amountInCents: 24000000,
    });
    const pending = createPendingSignup();
    const markFailed = vi.fn();
    const activateFromApprovedPayment = vi.fn().mockResolvedValue({
      tenantId: 'tenant-new',
      userId: 'user-admin-new',
      subscriptionId: 'sub-new',
      paymentTransactionId: 'pay-new',
      pendingSignupId: 'pending-1',
      alreadyCompleted: false,
    });
    const pendingRepo: PendingSignupRepositoryPort = {
      existsActiveUserByEmail: vi.fn(),
      create: vi.fn(),
      findByReference: vi.fn().mockResolvedValue(pending),
      markFailed,
    };
    const activation: AccountActivationPort = {
      activateFromApprovedPayment,
    };
    const eventStore: WebhookEventStorePort = {
      hasBeenProcessed: vi.fn().mockResolvedValue(false),
      recordProcessed: vi.fn(),
    };

    const useCase = new ProcessWompiWebhookUseCase(
      createGateway(),
      pendingRepo,
      activation,
      eventStore,
    );

    const result = await useCase.execute({
      payload,
      headerChecksum: checksum,
    });

    expect(result).toEqual({
      received: true,
      duplicated: false,
      action: 'ACTIVATED',
      reference: 'FT-1700000000-ABCDEF',
      status: 'APPROVED',
    });
    expect(activateFromApprovedPayment).toHaveBeenCalledTimes(1);
    expect(markFailed).not.toHaveBeenCalled();
  });

  it('marks PendingSignup as FAILED on DECLINED payment without activating access', async () => {
    const { payload, checksum } = buildSignedWebhookPayload({
      status: 'DECLINED',
      amountInCents: 24000000,
    });
    const pending = createPendingSignup();
    const markFailed = vi.fn().mockResolvedValue(undefined);
    const activateFromApprovedPayment = vi.fn();
    const recordProcessed = vi.fn().mockResolvedValue(undefined);
    const pendingRepo: PendingSignupRepositoryPort = {
      existsActiveUserByEmail: vi.fn(),
      create: vi.fn(),
      findByReference: vi.fn().mockResolvedValue(pending),
      markFailed,
    };
    const activation: AccountActivationPort = {
      activateFromApprovedPayment,
    };
    const eventStore: WebhookEventStorePort = {
      hasBeenProcessed: vi.fn().mockResolvedValue(false),
      recordProcessed,
    };

    const useCase = new ProcessWompiWebhookUseCase(
      createGateway(),
      pendingRepo,
      activation,
      eventStore,
    );

    const result = await useCase.execute({
      payload,
      headerChecksum: checksum,
    });

    expect(result).toEqual({
      received: true,
      duplicated: false,
      action: 'MARKED_FAILED',
      reference: 'FT-1700000000-ABCDEF',
      status: 'DECLINED',
    });
    expect(markFailed).toHaveBeenCalledTimes(1);
    expect(recordProcessed).toHaveBeenCalledTimes(1);
    expect(activateFromApprovedPayment).not.toHaveBeenCalled();
  });

  it('marks PendingSignup as FAILED on VOIDED and ERROR without activating Tenant or User', async () => {
    for (const status of ['VOIDED', 'ERROR'] as const) {
      const { payload, checksum } = buildSignedWebhookPayload({
        id: `tx-${status.toLowerCase()}`,
        status,
        amountInCents: 24000000,
      });
      const pending = createPendingSignup();
      const markFailed = vi.fn().mockResolvedValue(undefined);
      const activateFromApprovedPayment = vi.fn();
      const recordProcessed = vi.fn().mockResolvedValue(undefined);
      const pendingRepo: PendingSignupRepositoryPort = {
        existsActiveUserByEmail: vi.fn(),
        create: vi.fn(),
        findByReference: vi.fn().mockResolvedValue(pending),
        markFailed,
      };
      const activation: AccountActivationPort = {
        activateFromApprovedPayment,
      };
      const eventStore: WebhookEventStorePort = {
        hasBeenProcessed: vi.fn().mockResolvedValue(false),
        recordProcessed,
      };

      const useCase = new ProcessWompiWebhookUseCase(
        createGateway(),
        pendingRepo,
        activation,
        eventStore,
      );

      const result = await useCase.execute({
        payload,
        headerChecksum: checksum,
      });

      expect(result).toEqual({
        received: true,
        duplicated: false,
        action: 'MARKED_FAILED',
        reference: 'FT-1700000000-ABCDEF',
        status,
      });
      expect(markFailed).toHaveBeenCalledWith(
        'FT-1700000000-ABCDEF',
        expect.stringContaining(status),
        expect.objectContaining({
          wompiTransactionId: `tx-${status.toLowerCase()}`,
          paymentStatus: status,
        }),
      );
      expect(activateFromApprovedPayment).not.toHaveBeenCalled();
    }
  });

  it('marks expired PendingSignup as EXPIRED on terminal failure without creating Tenant or User', async () => {
    const { payload, checksum } = buildSignedWebhookPayload({
      status: 'DECLINED',
      amountInCents: 24000000,
    });
    const expiredPending = PendingSignup.rehydrate({
      reference: 'FT-1700000000-ABCDEF',
      companyName: 'Instalaciones CCTV S.A.S.',
      adminName: 'Carlos Mendoza',
      email: 'carlos@cctv.co',
      phone: '+573001112233',
      city: 'Medellín',
      country: 'Colombia',
      location: 'Medellín, Colombia',
      passwordHash: 'hashed:Secret123!',
      planCode: 'pro',
      amountInCents: 24000000,
      currency: 'COP',
      status: 'PENDING_PAYMENT',
      expiresAt: new Date(Date.now() - 60_000),
      failureReason: null,
      tenantId: null,
      userId: null,
    });
    const markExpired = vi.fn().mockResolvedValue(undefined);
    const markFailed = vi.fn();
    const activateFromApprovedPayment = vi.fn();
    const pendingRepo: PendingSignupRepositoryPort = {
      existsActiveUserByEmail: vi.fn(),
      create: vi.fn(),
      findByReference: vi.fn().mockResolvedValue(expiredPending),
      markFailed,
      markExpired,
    };

    const useCase = new ProcessWompiWebhookUseCase(
      createGateway(),
      pendingRepo,
      { activateFromApprovedPayment },
      {
        hasBeenProcessed: vi.fn().mockResolvedValue(false),
        recordProcessed: vi.fn().mockResolvedValue(undefined),
      },
    );

    const result = await useCase.execute({ payload, headerChecksum: checksum });

    expect(result).toEqual({
      received: true,
      duplicated: false,
      action: 'MARKED_EXPIRED',
      reference: 'FT-1700000000-ABCDEF',
      status: 'DECLINED',
    });
    expect(markExpired).toHaveBeenCalledTimes(1);
    expect(markFailed).not.toHaveBeenCalled();
    expect(activateFromApprovedPayment).not.toHaveBeenCalled();
  });

  it('returns 200 idempotent IGNORED without duplicating when PendingSignup is already COMPLETED even with a new eventId', async () => {
    const { payload, checksum } = buildSignedWebhookPayload({
      status: 'APPROVED',
      timestamp: 1700000999,
      amountInCents: 24000000,
    });
    const completedPending = PendingSignup.rehydrate({
      reference: 'FT-1700000000-ABCDEF',
      companyName: 'Instalaciones CCTV S.A.S.',
      adminName: 'Carlos Mendoza',
      email: 'carlos@cctv.co',
      phone: '+573001112233',
      city: 'Medellín',
      country: 'Colombia',
      location: 'Medellín, Colombia',
      passwordHash: 'hashed:Secret123!',
      planCode: 'pro',
      amountInCents: 24000000,
      currency: 'COP',
      status: 'COMPLETED',
      expiresAt: new Date(Date.now() + 60_000),
      failureReason: null,
      tenantId: 'tenant-1',
      userId: 'user-1',
    });
    const activateFromApprovedPayment = vi.fn();
    const recordProcessed = vi.fn().mockResolvedValue(undefined);
    const pendingRepo: PendingSignupRepositoryPort = {
      existsActiveUserByEmail: vi.fn(),
      create: vi.fn(),
      findByReference: vi.fn().mockResolvedValue(completedPending),
      markFailed: vi.fn(),
    };

    const useCase = new ProcessWompiWebhookUseCase(
      createGateway(),
      pendingRepo,
      { activateFromApprovedPayment },
      {
        hasBeenProcessed: vi.fn().mockResolvedValue(false),
        recordProcessed,
      },
    );

    const result = await useCase.execute({ payload, headerChecksum: checksum });

    expect(result).toEqual({
      received: true,
      duplicated: true,
      action: 'IGNORED',
      reference: 'FT-1700000000-ABCDEF',
      status: 'APPROVED',
    });
    expect(activateFromApprovedPayment).not.toHaveBeenCalled();
    expect(recordProcessed).toHaveBeenCalledTimes(1);
  });
});

describe('GetCheckoutStatusUseCase', () => {
  it('returns checkout status without exposing passwordHash or personal credentials', async () => {
    const pending = PendingSignup.rehydrate({
      reference: 'FT-SAFE-001',
      companyName: 'Seguridad S.A.S.',
      adminName: 'Admin Seguro',
      email: 'admin@seguridad.co',
      phone: '+573001112233',
      city: 'Bogotá',
      country: 'Colombia',
      location: 'Bogotá, Colombia',
      passwordHash: '$2b$12$secretbcryptvalue',
      planCode: 'pro',
      amountInCents: 24000000,
      currency: 'COP',
      status: 'PENDING_PAYMENT',
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      failureReason: null,
      tenantId: null,
      userId: null,
      wompiTransactionId: null,
    });
    const pendingRepo: PendingSignupRepositoryPort = {
      existsActiveUserByEmail: vi.fn(),
      create: vi.fn(),
      findByReference: vi.fn().mockResolvedValue(pending),
      markFailed: vi.fn(),
    };

    const status = await new GetCheckoutStatusUseCase(pendingRepo).execute(
      'FT-SAFE-001',
    );
    const serialized = JSON.stringify(status);

    expect(status.status).toBe('PENDING_PAYMENT');
    expect(status.activated).toBe(false);
    expect(serialized).not.toContain('passwordHash');
    expect(serialized).not.toContain('secretbcryptvalue');
    expect(serialized).not.toContain('admin@seguridad.co');
  });

  it('reconciles authoritative APPROVED transaction via Wompi lookup if webhook has not arrived yet', async () => {
    const baseProps = {
      reference: 'FT-SYNC-001',
      companyName: 'Seguridad S.A.S.',
      adminName: 'Admin Seguro',
      email: 'admin@seguridad.co',
      phone: '+573001112233',
      city: 'Bogotá',
      country: 'Colombia',
      location: 'Bogotá, Colombia',
      passwordHash: '$2b$12$hash',
      planCode: 'basico' as const,
      amountInCents: 8000000,
      currency: 'COP' as const,
      status: 'PENDING_PAYMENT' as const,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      failureReason: null,
      tenantId: null,
      userId: null,
      wompiTransactionId: null,
    };
    const pendingBefore = PendingSignup.rehydrate(baseProps);
    const completedAfter = PendingSignup.rehydrate({
      ...baseProps,
      status: 'COMPLETED',
      tenantId: 'tenant-sync',
      userId: 'user-sync',
      wompiTransactionId: 'wompi-tx-99',
    });

    const findByReference = vi
      .fn()
      .mockResolvedValueOnce(pendingBefore)
      .mockResolvedValueOnce(completedAfter);
    const activateFromApprovedPayment = vi.fn().mockResolvedValue({
      tenantId: 'tenant-sync',
      userId: 'user-sync',
      subscriptionId: 'sub-sync',
      paymentTransactionId: 'pay-sync',
      pendingSignupId: 'ps-sync',
      alreadyCompleted: false,
    });
    const gateway: PaymentGatewayPort = {
      createCheckoutPayload: vi.fn(),
      verifyWebhookSignature: vi.fn(),
      fetchTransactionById: vi.fn().mockResolvedValue({
        id: 'wompi-tx-99',
        reference: 'FT-SYNC-001',
        status: 'APPROVED',
        amountInCents: 8000000,
        currency: 'COP',
        paymentMethodType: 'NEQUI',
      }),
    };

    const result = await new GetCheckoutStatusUseCase(
      {
        existsActiveUserByEmail: vi.fn(),
        create: vi.fn(),
        findByReference,
        markFailed: vi.fn(),
      },
      gateway,
      { activateFromApprovedPayment },
    ).executeByTransactionId('wompi-tx-99');

    expect(activateFromApprovedPayment).toHaveBeenCalledTimes(1);
    expect(result.status).toBe('COMPLETED');
    expect(result.activated).toBe(true);
    expect(result.transactionId).toBe('wompi-tx-99');
  });
});

describe('CreateCheckoutIntentUseCase', () => {
  it('retries automatically with a fresh reference when reference collision occurs and supports explicit city/country', async () => {
    const savedSignups: PendingSignup[] = [];
    const createMock = vi
      .fn()
      .mockRejectedValueOnce(new PendingSignupReferenceConflictError('FT-DUP'))
      .mockImplementationOnce(async (signup: PendingSignup) => {
        savedSignups.push(signup);
        return signup;
      });
    const pendingRepo: PendingSignupRepositoryPort = {
      existsActiveUserByEmail: vi.fn().mockResolvedValue(false),
      create: createMock,
      findByReference: vi.fn(),
      markFailed: vi.fn(),
    };
    const createCheckoutPayload = vi.fn(({ reference, amountInCents, currency }) => ({
      publicKey: 'pub_test_123',
      reference,
      amountInCents,
      currency,
      signature: `sig:${reference}`,
      redirectUrl: 'https://fieldtasker.onrender.com/pago/exito',
    }));
    const gateway: PaymentGatewayPort = {
      createCheckoutPayload,
      verifyWebhookSignature: vi.fn(),
      fetchTransactionById: vi.fn(),
    };

    const useCase = new CreateCheckoutIntentUseCase(pendingRepo, gateway);
    const result = await useCase.execute({
      companyName: 'Redes Eléctricas S.A.S.',
      adminName: 'Ana Torres',
      email: 'ANA@REDES.CO',
      phone: '+573001112233',
      city: 'Bogotá',
      country: 'Colombia',
      password: 'Password123!',
      planCode: 'PRO',
    });

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createCheckoutPayload).toHaveBeenCalledTimes(2);
    expect(savedSignups).toHaveLength(1);
    expect(savedSignups[0]?.city).toBe('Bogotá');
    expect(savedSignups[0]?.country).toBe('Colombia');
    expect(savedSignups[0]?.status).toBe('PENDING_PAYMENT');
    expect(result.reference).toBe(savedSignups[0]?.reference);
    expect(result.signature).toBe(`sig:${savedSignups[0]?.reference}`);
  });

  it('rejects checkout intent when email already belongs to an existing user', async () => {
    const pendingRepo: PendingSignupRepositoryPort = {
      existsActiveUserByEmail: vi.fn().mockResolvedValue(true),
      create: vi.fn(),
      findByReference: vi.fn(),
      markFailed: vi.fn(),
    };
    const gateway: PaymentGatewayPort = {
      createCheckoutPayload: vi.fn(),
      verifyWebhookSignature: vi.fn(),
      fetchTransactionById: vi.fn(),
    };

    const useCase = new CreateCheckoutIntentUseCase(pendingRepo, gateway);

    await expect(
      useCase.execute({
        companyName: 'Redes S.A.S.',
        adminName: 'Ana Torres',
        email: 'taken@redes.co',
        phone: '+573001112233',
        password: 'Password123!',
        planCode: 'BASIC',
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
  });
});

describe('WompiHttpGateway redirectUrl resolution', () => {
  const originalEnv = {
    WOMPI_REDIRECT_URL: process.env['WOMPI_REDIRECT_URL'],
    FRONTEND_URL: process.env['FRONTEND_URL'],
    APP_FRONTEND_URL: process.env['APP_FRONTEND_URL'],
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('uses explicit https WOMPI_REDIRECT_URL and normalizes duplicate slashes', () => {
    process.env['WOMPI_REDIRECT_URL'] =
      '"https://fieldtasker.onrender.com//pago/exito/"';
    const gateway = new WompiHttpGateway(new WompiSignatureVerifier());

    expect(gateway.resolveRedirectUrl()).toBe(
      'https://fieldtasker.onrender.com/pago/exito',
    );
  });

  it('rejects localhost or non-https WOMPI_REDIRECT_URL explicitly', () => {
    process.env['WOMPI_REDIRECT_URL'] = 'http://localhost:4200/pago/exito';
    const gateway = new WompiHttpGateway(new WompiSignatureVerifier());

    expect(() => gateway.resolveRedirectUrl()).toThrow(
      ServiceUnavailableException,
    );
  });

  it('builds clean https redirectUrl from FRONTEND_URL/APP_FRONTEND_URL and skips localhost', () => {
    delete process.env['WOMPI_REDIRECT_URL'];
    process.env['FRONTEND_URL'] = 'https://fieldtasker.onrender.com///';
    process.env['APP_FRONTEND_URL'] = 'http://localhost:4200';
    const gateway = new WompiHttpGateway(new WompiSignatureVerifier());

    expect(gateway.resolveRedirectUrl()).toBe(
      'https://fieldtasker.onrender.com/pago/exito',
    );

    delete process.env['FRONTEND_URL'];
    process.env['APP_FRONTEND_URL'] = 'http://localhost:4200';
    expect(gateway.resolveRedirectUrl()).toBe(
      'https://fieldtasker.onrender.com/pago/exito',
    );
  });

  it('builds a clean Wompi checkoutUrl with https redirectUrl and integrity signature', () => {
    const prevPub = process.env['WOMPI_PUBLIC_KEY'];
    const prevInt = process.env['WOMPI_INTEGRITY_SECRET'];
    process.env['WOMPI_PUBLIC_KEY'] = 'pub_test_abc';
    process.env['WOMPI_INTEGRITY_SECRET'] = TEST_INTEGRITY_SECRET;
    process.env['WOMPI_REDIRECT_URL'] =
      'https://fieldtasker.onrender.com/pago/exito';

    try {
      const gateway = new WompiHttpGateway(new WompiSignatureVerifier());
      const payload = gateway.createCheckoutPayload({
        reference: 'FT-1700000-TEST',
        amountInCents: 8000000,
        currency: 'COP',
      });

      expect(payload.redirectUrl).toBe(
        'https://fieldtasker.onrender.com/pago/exito',
      );
      expect(payload.checkoutUrl).toContain('https://checkout.wompi.co/p/?');
      expect(payload.checkoutUrl).toContain('reference=FT-1700000-TEST');
      expect(payload.checkoutUrl).toContain(
        `redirect-url=${encodeURIComponent('https://fieldtasker.onrender.com/pago/exito')}`,
      );
    } finally {
      if (prevPub === undefined) delete process.env['WOMPI_PUBLIC_KEY'];
      else process.env['WOMPI_PUBLIC_KEY'] = prevPub;
      if (prevInt === undefined) delete process.env['WOMPI_INTEGRITY_SECRET'];
      else process.env['WOMPI_INTEGRITY_SECRET'] = prevInt;
    }
  });
});
