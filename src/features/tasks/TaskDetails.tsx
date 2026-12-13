import {
  Activity,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  Copy,
  Download,
  HardDrive,
  LoaderCircle,
  X,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { taskTime } from '../../shared/presentation';
import { progressValue } from '../../shared/progress';
import { TaskProgress } from '../../shared/TaskProgress';
import type { Job } from '../../shared/types';
import { canCancel, isActive, stageLabel, taskStatus, taskTitle, type TaskFlow } from './model';

export function TaskIcon({
  job,
  state = job.state,
  issues = job.issues,
}: {
  job: Job;
  state?: Job['state'];
  issues?: number;
}) {
  const Icon =
    state === 'failed'
      ? CircleAlert
      : state === 'complete'
        ? issues
          ? CircleAlert
          : Check
        : state === 'cancelled'
          ? X
          : state === 'queued'
            ? Clock3
            : progressValue(job).percent == null
              ? LoaderCircle
              : job.kind === 'scan'
                ? HardDrive
                : job.kind === 'duplicates'
                  ? Copy
                  : Activity;
  return (
    <Icon
      size={18}
      strokeWidth={1.65}
      aria-hidden="true"
      className={`task-icon ${state} ${issues && state === 'complete' ? 'with-issues' : ''} ${Icon === LoaderCircle ? 'loading-spinner' : ''}`}
    />
  );
}

export function TaskDetails({
  flow,
  expanded,
  toggle,
  visible,
  acknowledge,
  cancel,
  currentId,
  timeLabel,
  exportCurrent,
}: {
  flow: TaskFlow;
  expanded: boolean;
  toggle: () => void;
  visible: boolean;
  acknowledge: (job: Job) => void;
  cancel: (job: Job) => void;
  currentId?: string;
  timeLabel?: string;
  exportCurrent?: () => void;
}) {
  const unread = flow.unread.map((job) => job.id).join('|');
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const requested = new Set<string>();
    const review = () => {
      if (
        expanded &&
        visible &&
        document.visibilityState === 'visible' &&
        document.hasFocus() &&
        !document.querySelector('dialog[open]')
      ) {
        for (const job of flow.unread) {
          const element = Array.from(
            content.current?.querySelectorAll<HTMLElement>('[data-error-id]') ?? [],
          ).find((node) => node.dataset.errorId === job.id);
          if (!element || requested.has(job.id)) continue;
          const rect = element.getBoundingClientRect();
          let left = Math.max(0, rect.left),
            right = Math.min(innerWidth, rect.right),
            top = Math.max(0, rect.top),
            bottom = Math.min(innerHeight, rect.bottom);
          for (let parent = element.parentElement; parent; parent = parent.parentElement) {
            const style = getComputedStyle(parent);
            if (/auto|scroll|hidden/.test(style.overflow + style.overflowY + style.overflowX)) {
              const clip = parent.getBoundingClientRect();
              left = Math.max(left, clip.left);
              right = Math.min(right, clip.right);
              top = Math.max(top, clip.top);
              bottom = Math.min(bottom, clip.bottom);
            }
            if (parent.matches(':popover-open')) break;
          }
          if (right <= left || bottom <= top) continue;
          const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
          if (!hit || !element.contains(hit)) continue;
          requested.add(job.id);
          acknowledge(job);
        }
      }
    };
    review();
    window.addEventListener('focus', review);
    document.addEventListener('focusin', review);
    document.addEventListener('scroll', review, true);
    document.addEventListener('visibilitychange', review);
    return () => {
      window.removeEventListener('focus', review);
      document.removeEventListener('focusin', review);
      document.removeEventListener('scroll', review, true);
      document.removeEventListener('visibilitychange', review);
    };
  }, [expanded, visible, unread, acknowledge]);
  const multiple = flow.stages.length > 1 || flow.root.kind === 'scan';
  const resultsAvailable =
    !!currentId &&
    flow.root.snapshotId === currentId &&
    flow.root.state === 'complete' &&
    flow.stages.some((job) => job.kind === 'snapshot-save' && job.state !== 'complete');
  return (
    <article
      className={`task-detail-card ${flow.state}`}
      data-flow-id={flow.id}
      data-flow-state={flow.state}
    >
      <div className="task-detail-heading">
        <button className="task-detail-toggle" aria-expanded={expanded} onClick={toggle}>
          {expanded && multiple ? (
            flow.root.kind === 'scan' ? (
              <HardDrive size={18} className="task-icon" aria-hidden="true" />
            ) : (
              <Activity size={18} className="task-icon" aria-hidden="true" />
            )
          ) : (
            <TaskIcon job={flow.current} state={flow.state} issues={flow.issues} />
          )}
          <span className="record-name">
            <strong title={flow.root.roots?.join('、') || taskTitle(flow)}>
              {taskTitle(flow)}
            </strong>
            {!(expanded && multiple) && <small>{taskStatus(flow)}</small>}
          </span>
          <time
            className="task-summary-time muted"
            title={taskTime(flow.root.started, true, false)}
            data-distinct={!!timeLabel}
          >
            {timeLabel ?? taskTime(flow.root.started, false, false)}
          </time>
          <ChevronRight size={16} className={expanded ? 'expanded-chevron' : ''} />
        </button>
        {canCancel(flow) && (
          <button className="task-cancel" onClick={() => cancel(flow.current)}>
            取消
          </button>
        )}
      </div>
      {expanded && (
        <div className="task-detail-content" ref={content}>
          <ol className={multiple ? 'task-stages' : 'task-stages single-stage'}>
            {flow.stages.map((job) => (
              <li key={job.id} data-stage-id={job.id} data-stage-kind={job.kind}>
                {multiple && <TaskIcon job={job} />}
                <div className="task-stage-body">
                  {multiple && (
                    <div className="task-stage-heading">
                      <span>{stageLabel(job)}</span>
                      {job.kind === 'scan' &&
                        job.analysisMs != null &&
                        job.state === 'complete' && (
                          <span className="muted number">
                            {(job.analysisMs / 1000).toFixed(2)} 秒
                          </span>
                        )}
                    </div>
                  )}
                  {job.error && (
                    <p
                      className="task-error error-text selectable"
                      data-error-id={job.id}
                      role={visible ? 'note' : undefined}
                    >
                      {job.error}
                    </p>
                  )}
                  {!(job.kind === 'scan' && job.state === 'complete' && multiple) && (
                    <TaskProgress job={job} compact />
                  )}
                  {isActive(job) &&
                    job.kind !== 'snapshot-save' &&
                    job.phase &&
                    !['准备', '等待当前任务'].includes(job.phase) && (
                      <p className="task-phase path" title={job.phase}>
                        {job.phase}
                      </p>
                    )}
                </div>
              </li>
            ))}
            {flow.waitingForChild && (
              <li>
                <Clock3 size={18} />
                <span>等待保存记录</span>
              </li>
            )}
          </ol>
          {resultsAvailable && <p className="task-result-note muted">结果可查看</p>}
          {!!flow.issues && (
            <p className="task-result-note progress-issues">
              {flow.issues.toLocaleString()} 项需查看
            </p>
          )}
          {resultsAvailable &&
            flow.failures.some((job) => job.kind === 'snapshot-save') &&
            exportCurrent && (
              <button className="task-export" onClick={exportCurrent}>
                <Download size={16} />
                导出快照
              </button>
            )}
        </div>
      )}
    </article>
  );
}
