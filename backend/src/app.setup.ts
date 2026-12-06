import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';

/**
 * Applies global security headers, CORS, and strict DTO validation to the app.
 */
export function configureApp(app: INestApplication): void {
  const configService = app.get(ConfigService);
  const rawOrigins = configService.get<string>(
    'CORS_ORIGIN',
    'http://localhost:5173',
  );
  const origins = rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(helmet());
  app.enableCors({
    origin: origins,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
}
