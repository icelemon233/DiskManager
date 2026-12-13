import { Clock3, LoaderCircle } from 'lucide-react';
import { jobLabels } from './api';
import type { Job } from './types';
import { progressValue } from './progress';

export function TaskProgress({ job, compact = false }: { job: Job; compact?: boolean }) {
  const { percent, counts } = progressValue(job);
  const active = job.state === 'running' || job.state === 'queued';
  const percentage = percent == null ? '' : `${percent.toLocaleString('zh-CN')}%`;
  if (!active && !counts && !job.issues) return null;

  return (
    <div className={`task-progress${compact ? ' compact' : ''}`}>
      {percent != null ? (
        <div className="progress-main">
          <div
            className="progress-track"
            data-state={job.state}
            role="progressbar"
            aria-label={`${jobLabels[job.kind] ?? job.kind}进度`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={`${percentage}${counts ? `，${counts}` : ''}`}
          >
            <span className="progress-fill" style={{ width: `${percent}%` }} />
          </div>
          <strong className="progress-value">{percentage}</strong>
        </div>
      ) : active ? (
        <div
          className="progress-loading"
          role="status"
          aria-label={`${jobLabels[job.kind] ?? job.kind}${job.state === 'queued' ? '等待中' : '处理中'}`}
        >
          {job.state === 'queued' ? (
            <Clock3 size={18} aria-hidden="true" />
          ) : (
            <LoaderCircle size={18} className="loading-spinner" aria-hidden="true" />
          )}
          <span>{job.state === 'queued' ? '等待中' : '处理中…'}</span>
        </div>
      ) : null}
      {(counts || job.issues > 0) && (
        <div className="progress-meta">
          {counts && <span>{counts}</span>}
          {job.issues > 0 && (
            <span className="progress-issues">{job.issues.toLocaleString()} 项需查看</span>
          )}
        </div>
      )}
    </div>
  );
}
