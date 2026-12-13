import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { Job } from '../../shared/types';
import { taskLabels } from './taskLabels';
import { progressValue } from '../../shared/progress';
import { TaskDetails, TaskIcon } from './TaskDetails';
import { taskStatus, taskTitle, type TaskFlow } from './model';
import './tasks.css';

export function TaskCenter({
  flows,
  suggested,
  activeCount,
  expandedSidebar,
  open,
  onOpenChange,
  acknowledge,
  cancel,
  showAll,
  currentId,
  exportCurrent,
}: {
  flows: TaskFlow[];
  suggested: TaskFlow | null;
  activeCount: number;
  expandedSidebar: boolean;
  open: boolean;
  onOpenChange: (value: boolean) => void;
  acknowledge: (job: Job) => void;
  cancel: (job: Job) => void;
  showAll: () => void;
  currentId?: string;
  exportCurrent: () => void;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const held = useRef<TaskFlow | null>(null);
  const [focused, setFocused] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const heldFlow = held.current
    ? (flows.find((flow) => flow.id === held.current?.id) ?? held.current)
    : null;
  const selected = suggested?.unread.length
    ? suggested
    : open
      ? (heldFlow ?? suggested)
      : (suggested ?? (focused ? heldFlow : null));
  const progress = selected ? progressValue(selected.current) : null;
  const measured =
    selected?.state === 'running' && progress?.percent != null && !selected.waitingForChild;
  function close() {
    if (popup.current?.matches(':popover-open')) popup.current.hidePopover();
  }
  function position() {
    if (!popup.current || !button.current || !popup.current.matches(':popover-open')) return;
    const anchor = button.current.getBoundingClientRect();
    const size = popup.current.getBoundingClientRect();
    popup.current.style.left = `${Math.max(8, Math.min(anchor.right - size.width, innerWidth - size.width - 8))}px`;
    popup.current.style.top = `${Math.max(52, Math.min(anchor.bottom + 8, innerHeight - size.height - 8))}px`;
  }
  useLayoutEffect(position, [open, expandedSidebar, detailId, flows]);
  useEffect(() => {
    if (!open) close();
  }, [open]);
  useEffect(() => {
    const outside = (event: Event) => {
      if (
        event.target instanceof Node &&
        popup.current?.matches(':popover-open') &&
        !popup.current.contains(event.target) &&
        !button.current?.contains(event.target)
      )
        close();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('focusin', outside);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('mousedown', outside, true);
      document.removeEventListener('focusin', outside);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, []);
  if (!selected) return null;
  const content = [...flows].sort((a, b) =>
    a.id === selected.id
      ? -1
      : b.id === selected.id
        ? 1
        : Number(b.active) - Number(a.active) || b.root.started - a.root.started,
  );
  const listed = content.slice(0, 10);
  const times = taskLabels(listed, true);
  return (
    <div className="sidebar-task" data-state={selected.state}>
      <button
        ref={button}
        type="button"
        className={`task-entry ${selected.state} ${open ? 'selected' : ''}`}
        popoverTarget={id}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${taskTitle(selected)}，${taskStatus(selected)}${measured ? `，${progress?.percent}%，${progress?.counts}` : ''}${activeCount > 1 ? `，${activeCount} 项未结束任务` : ''}`}
        title={!expandedSidebar ? `${taskTitle(selected)} · ${taskStatus(selected)}` : undefined}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) {
            held.current = selected;
            setFocused(true);
          }
        }}
        onBlur={() => setFocused(false)}
        onClick={() => {
          held.current = selected;
          setDetailId(selected.id);
        }}
      >
        <TaskIcon job={selected.current} state={selected.state} issues={selected.issues} />
        <span className="task-entry-content">
          <span className="task-entry-heading">
            <strong>{taskTitle(selected)}</strong>
            {activeCount > 1 && (
              <span className="task-count" title="未结束任务">
                {activeCount}
              </span>
            )}
            <ChevronRight size={15} />
          </span>
          {measured && progress ? (
            <>
              <span className="task-entry-progress">
                <span
                  className="task-entry-track"
                  role="progressbar"
                  aria-label={`${taskTitle(selected)}进度`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress.percent!}
                >
                  <i style={{ width: progress.percent + '%' }} />
                </span>
                <span className="number">{progress.percent}%</span>
              </span>
              <small title={progress.counts}>{progress.counts}</small>
            </>
          ) : (
            <small className={selected.state === 'failed' ? 'error-text' : ''}>
              {taskStatus(selected)}
            </small>
          )}
        </span>
        {!expandedSidebar && activeCount > 1 && (
          <span className="task-count collapsed-count">{activeCount}</span>
        )}
      </button>
      <span className="sr-only" role={selected.unread.length ? 'alert' : 'status'}>
        {taskTitle(selected)}，{taskStatus(selected)}
      </span>
      <div
        ref={popup}
        id={id}
        popover="auto"
        role="dialog"
        aria-label="任务详情"
        className="task-popover"
        onToggle={(event) => {
          const shown = (event.nativeEvent as ToggleEvent).newState === 'open';
          onOpenChange(shown);
          if (shown) {
            position();
            popup.current?.focus({ preventScroll: true });
          }
        }}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            close();
            button.current?.focus({ preventScroll: true });
          }
        }}
      >
        <div className="task-popover-heading">
          <strong>任务</strong>
          <span className="muted">{activeCount > 0 ? `${activeCount} 项未结束` : ''}</span>
        </div>
        <div className="task-popover-list">
          {listed.map((flow) => (
            <TaskDetails
              key={flow.id}
              flow={flow}
              timeLabel={times.get(flow.id)}
              expanded={open && detailId === flow.id}
              toggle={() => setDetailId((value) => (value === flow.id ? null : flow.id))}
              visible={open}
              acknowledge={acknowledge}
              cancel={cancel}
              currentId={currentId}
              exportCurrent={exportCurrent}
            />
          ))}
        </div>
        <button
          className="text-button task-show-all"
          onClick={() => {
            close();
            showAll();
          }}
        >
          查看全部任务
        </button>
      </div>
    </div>
  );
}
