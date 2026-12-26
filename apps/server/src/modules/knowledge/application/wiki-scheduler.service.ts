import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';

import { loadAiConfig } from '../../../config/ai-config';

import { CompileWikiUseCase } from './compile-wiki.use-case';

const JOB_NAME = 'wiki-compile-weekly';

/** Wiki 每周定时编译：按 WIKI_COMPILE_CRON 与 TZ 动态注册；禁用时不注册 */
@Injectable()
export class WikiSchedulerService implements OnApplicationBootstrap, OnModuleDestroy {
  constructor(
    private readonly schedulerRegistry: SchedulerRegistry,
    private readonly compileWiki: CompileWikiUseCase
  ) {}

  onApplicationBootstrap(): void {
    const config = loadAiConfig();
    if (!config.wikiCompileEnabled) {
      return;
    }
    const job = new CronJob(
      config.wikiCompileCron,
      () => {
        void this.compileWiki.execute('scheduled').catch((error: unknown) => {
          console.warn(
            `[wiki-scheduler] 定时编译未完成：${error instanceof Error ? error.message : 'unknown'}`
          );
        });
      },
      null,
      false,
      config.tz
    );
    this.schedulerRegistry.addCronJob(JOB_NAME, job);
    job.start();
  }

  onModuleDestroy(): void {
    try {
      const job = this.schedulerRegistry.getCronJob(JOB_NAME);
      void job.stop();
      this.schedulerRegistry.deleteCronJob(JOB_NAME);
    } catch {
      // 未注册定时任务（WIKI_COMPILE_ENABLED=false）时无需处理
    }
  }
}
