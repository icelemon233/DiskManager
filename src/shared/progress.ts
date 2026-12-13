import type { Job } from './types';

export function progressValue(job: Job) {
  const validCompleted = Number.isFinite(job.completed) && job.completed >= 0;
  const completed = validCompleted ? job.completed : 0;
  const total = job.total != null && Number.isFinite(job.total) && job.total > 0 ? job.total : null;
  const measured = validCompleted && total != null && completed <= total;
  const percent =
    measured && job.state !== 'queued' ? Math.floor((completed / total) * 1000) / 10 : null;
  const unit = job.kind === 'snapshot-save' ? '个索引项' : '项';
  const counts =
    measured && !['complete', 'queued'].includes(job.state)
      ? `${completed.toLocaleString()} / ${total.toLocaleString()} ${unit}`
      : completed > 0 || job.total === 0
        ? `${completed.toLocaleString()} ${unit}`
        : '';
  return { completed, total, percent, counts };
}
