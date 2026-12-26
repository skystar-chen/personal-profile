import { Injectable, OnModuleDestroy } from '@nestjs/common';

import { loadAiConfig } from '../../config/ai-config';

import { openAiDatabase } from './ai-connection';

import type Database from 'better-sqlite3';

/** AI 数据库连接服务：全局单例，持有 better-sqlite3 连接（已加载 sqlite-vec 并建表） */
@Injectable()
export class AiDbService implements OnModuleDestroy {
  private readonly database: Database.Database;

  constructor() {
    const config = loadAiConfig();
    this.database = openAiDatabase(config.aiDbPath);
  }

  get db(): Database.Database {
    return this.database;
  }

  onModuleDestroy(): void {
    if (this.database.open) {
      this.database.close();
    }
  }
}
