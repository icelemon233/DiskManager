import { filename, jobLabels } from '../../shared/api.ts';
import type { Job } from '../../shared/types';

export interface TaskFlow {
  id: string;
  root: Job;
  stages: Job[];
  current: Job;
  state: Job['state'];
  active: boolean;
  waitingForChild: boolean;
  failures: Job[];
  unread: Job[];
  finished: number | null;
  issues: number;
}
export const isActive = (job: Job) => job.state === 'running' || job.state === 'queued';

export function groupTasks(jobs: Job[]): TaskFlow[] {
  const byId = new Map(jobs.map((job) => [job.id, job]));
  const groups = new Map<string, Job[]>();
  for (const job of jobs) {
    const id = job.parentId || job.id;
    groups.set(id, [...(groups.get(id) ?? []), job]);
  }
  return [...groups]
    .map(([id, records]): TaskFlow => {
      const root = byId.get(id) ?? records[0];
      const stages = [...records].sort((a, b) =>
        a.id === b.id ? 0 : a.id === root.id ? -1 : b.id === root.id ? 1 : a.started - b.started,
      );
      const waitingForChild = (root.childIds ?? []).some((child) => !byId.has(child));
      const activeStages = stages.filter(isActive);
      const failures = stages.filter((job) => job.state === 'failed');
      const current =
        activeStages.find((job) => job.state === 'running' && job.kind !== 'snapshot-save') ??
        activeStages.find((job) => job.state === 'running') ??
        activeStages[0] ??
        failures[0] ??
        stages.at(-1)!;
      const active = activeStages.length > 0 || waitingForChild;
      const state = failures.length
        ? 'failed'
        : active
          ? current.state === 'running'
            ? 'running'
            : 'queued'
          : stages.some((job) => job.state === 'cancelled')
            ? 'cancelled'
            : 'complete';
      return {
        id,
        root,
        stages,
        current,
        state,
        active,
        waitingForChild,
        failures,
        unread: failures.filter((job) => !job.acknowledged),
        finished: active ? null : Math.max(0, ...stages.map((job) => job.finished ?? 0)) || null,
        issues: stages.reduce((sum, job) => sum + job.issues, 0),
      };
    })
    .sort((a, b) => b.root.started - a.root.started || a.id.localeCompare(b.id));
}

export function taskTitle(flow: TaskFlow) {
  const title = jobLabels[flow.root.kind] ?? flow.root.kind;
  const roots = flow.root.roots;
  if (!['scan', 'refresh', 'snapshot-save'].includes(flow.root.kind) || !roots?.length)
    return title;
  return `${title} ${roots.length === 1 ? filename(roots[0]) : `${roots.length} 个位置`}`;
}

export function stageLabel(job: Job) {
  if (job.superseded) return '已由新记录替代';
  if (job.kind === 'snapshot-save') {
    if (job.state === 'failed') return '保存失败';
    if (job.state === 'queued') return '等待保存记录';
    if (job.state === 'complete') return '记录已保存';
    if (job.state === 'cancelled') return '保存已取消';
    return job.phase.includes('索引') ? '正在整理记录' : '正在保存记录';
  }
  if (job.state === 'queued') return '等待执行';
  if (job.state === 'failed') return '执行失败';
  if (job.state === 'cancelled') return '已取消';
  if (job.state === 'complete') return job.kind === 'scan' ? '分析完成' : '已完成';
  const labels: Record<string, string> = {
    scan: '正在分析',
    refresh: '正在刷新',
    duplicates: '正在校验内容',
    operations: '正在处理文件',
    cache: '正在清理',
    export: '正在导出',
    import: '正在导入',
    plan: '正在生成清单',
    'cache-preview': '正在分析缓存',
    'rule-preview': '正在分析规则',
    authorization: '等待 Windows 授权',
  };
  return labels[job.kind] ?? '处理中…';
}
export function taskStatus(flow: TaskFlow) {
  if (flow.state === 'failed')
    return flow.failures.some((job) => job.kind === 'snapshot-save') ? '保存失败' : '执行失败';
  if (flow.waitingForChild) return '等待保存记录';
  if (flow.active) return stageLabel(flow.current);
  if (flow.state === 'cancelled') return '已取消';
  return flow.issues ? '已完成，有提示' : '已完成';
}
export function taskPriority(flow: TaskFlow) {
  if (flow.unread.length) return 0;
  if (flow.active && flow.current.state === 'running' && flow.current.kind !== 'snapshot-save')
    return 1;
  if (flow.active && flow.current.state === 'running') return 2;
  if (flow.active) return 3;
  return 4;
}
export function canCancel(flow: TaskFlow) {
  return flow.active && isActive(flow.current) && flow.current.kind !== 'snapshot-save';
}
