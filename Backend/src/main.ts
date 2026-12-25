import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableCors({
    origin: process.env['APP_FRONTEND_URL']?.trim() || 'http://localhost:4200',
    credentials: true,
    allowedHeaders: ['Authorization', 'Content-Type', 'x-request-id'],
  });

  await app.listen(process.env['PORT'] ?? 3000, '0.0.0.0');
}

await bootstrap();
