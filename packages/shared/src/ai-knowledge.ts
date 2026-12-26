/** Wiki 编译触发方式 */
export type WikiCompileTrigger = 'scheduled' | 'manual';

/** Wiki 编译运行状态 */
export type WikiCompileStatus = 'running' | 'succeeded' | 'failed' | 'skipped';

/** Wiki 编译运行记录视图 */
export interface WikiCompileRunView {
  id: string;
  trigger: WikiCompileTrigger;
  status: WikiCompileStatus;
  /** 本次编译覆盖的时间范围起点（毫秒时间戳） */
  rangeStartAt: number;
  /** 本次编译覆盖的时间范围终点（毫秒时间戳，创建运行记录时的服务端快照） */
  rangeEndAt: number;
  changedSourceCount: number;
  pagesCreated: number;
  pagesUpdated: number;
  startedAt: number;
  finishedAt: number | null;
  errorMessage: string | null;
}
