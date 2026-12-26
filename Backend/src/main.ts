import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://fieldtasker.onrender.com',
  'https://field-tasker-f193d.web.app',
  'http://localhost:4200',
];

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

function buildAllowedOrigins(): Set<string> {
  const envOrigins = [
    ...(process.env['APP_FRONTEND_URL'] ?? '').split(','),
    ...(process.env['FRONTEND_URL'] ?? '').split(','),
  ]
    .map(normalizeOrigin)
    .filter(Boolean);

  return new Set([
    ...DEFAULT_ALLOWED_ORIGINS.map(normalizeOrigin),
    ...envOrigins,
  ]);
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  const expressInstance = app.getHttpAdapter().getInstance() as {
    set?: (setting: string, val: unknown) => void;
  };
  expressInstance.set?.('trust proxy', 1);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const allowedOrigins = buildAllowedOrigins();

  app.enableCors({
    origin: (
      requestOrigin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!requestOrigin) {
        callback(null, true);
        return;
      }

      const normalizedOrigin = normalizeOrigin(requestOrigin);
      callback(null, allowedOrigins.has(normalizedOrigin));
    },
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'x-request-id',
    ],
    credentials: true,
  });

  await app.listen(process.env['PORT'] ?? 3000, '0.0.0.0');
}

await bootstrap();
