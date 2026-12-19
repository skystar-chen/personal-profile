import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { seedDatabase } from './database/seed';

async function bootstrap(): Promise<void> {
  // 启动前种子化：建表 + 空表写入简历数据（幂等，非空跳过）
  seedDatabase();

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const config = app.get(ConfigService);

  const corsOrigin = config.get<string>('CORS_ORIGIN');
  if (corsOrigin) {
    app.enableCors({ origin: corsOrigin });
  }

  app.useLogger(app.get(Logger));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    })
  );

  const port = config.get<number>('PORT') ?? 3001;
  await app.listen(port);
  app.get(Logger).log(`Server running at http://localhost:${port}`);
}

void bootstrap();
