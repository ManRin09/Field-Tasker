import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool, type PoolConfig } from 'pg';

interface ResolvedDatabaseConfig {
  readonly poolConfig: PoolConfig;
  readonly hostSummary: string;
}

function stripSurroundingQuotes(rawUrl: string | undefined): string | undefined {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.replace(/^["']|["']$/g, '').trim() || undefined;
}

function resolveDatabaseConfig(
  rawUrl: string | undefined,
): ResolvedDatabaseConfig {
  const cleaned = stripSurroundingQuotes(rawUrl);
  if (!cleaned) {
    return {
      poolConfig: {
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
      },
      hostSummary: 'UNCONFIGURED',
    };
  }

  try {
    const parsed = new URL(cleaned);
    const isSupabaseHost =
      parsed.hostname.endsWith('.supabase.co') ||
      parsed.hostname.endsWith('.supabase.com');

    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    const isSslDisabled = sslMode === 'disable';
    const requiresRelaxedSsl =
      !isSslDisabled &&
      (isSupabaseHost || sslMode === 'require' || sslMode === 'no-verify');

    if (requiresRelaxedSsl) {
      parsed.searchParams.delete('sslmode');
      parsed.searchParams.delete('uselibpqcompat');
    }

    const port = parsed.port || '5432';
    return {
      poolConfig: {
        connectionString: parsed.toString(),
        ...(requiresRelaxedSsl ? { ssl: { rejectUnauthorized: false } } : {}),
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
      },
      hostSummary: `${parsed.hostname}:${port}${parsed.pathname}`,
    };
  } catch {
    return {
      poolConfig: {
        connectionString: cleaned,
        max: 10,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
      },
      hostSummary: 'CUSTOM_CONNECTION_STRING',
    };
  }
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: Pool;
  private readonly hostSummary: string;

  constructor() {
    const rawUrl = process.env['DATABASE_URL'] || process.env['DIRECT_URL'];
    const { poolConfig, hostSummary } = resolveDatabaseConfig(rawUrl);
    const pool = new Pool(poolConfig);
    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pool = pool;
    this.hostSummary = hostSummary;

    if (!poolConfig.connectionString) {
      this.logger.error(
        'DATABASE_URL is not configured; PrismaService cannot connect to PostgreSQL.',
      );
    }

    this.pool.on('error', (error: Error) => {
      this.logger.error(
        `Unexpected PostgreSQL pool error (${this.hostSummary}): ${error.message}`,
      );
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log(`Connected to PostgreSQL via PrismaPg (${this.hostSummary})`);
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    await this.pool.end();
  }
}
