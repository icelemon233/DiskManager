import { useState } from 'react';
import { ListChecks } from 'lucide-react';
import type { Job } from '../../shared/types';
import { taskLabels } from './taskLabels';
import { TaskDetails } from './TaskDetails';
import type { TaskFlow } from './model';

export function Tasks({
  flows,
  active,
  acknowledge,
  cancel,
  currentId,
  exportCurrent,
}: {
  flows: TaskFlow[];
  active: boolean;
  acknowledge: (job: Job) => void;
  cancel: (job: Job) => void;
  currentId?: string;
  exportCurrent: () => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const running = flows.filter((flow) => flow.active);
  const ended = flows.filter((flow) => !flow.active);
  const times = taskLabels(flows, false);
  const render = (flow: TaskFlow) => (
    <TaskDetails
      key={flow.id}
      flow={flow}
      timeLabel={times.get(flow.id)}
      expanded={expanded[flow.id] ?? flow.active}
      toggle={() =>
        setExpanded((value) => ({ ...value, [flow.id]: !(value[flow.id] ?? flow.active) }))
      }
      visible={active}
      acknowledge={acknowledge}
      cancel={cancel}
      currentId={currentId}
      exportCurrent={exportCurrent}
    />
  );
  return (
    <div className="page-body tasks-page">
      <div className="page-heading">
        <h1>后台任务</h1>
      </div>
      {running.length > 0 && <div className="task-list">{running.map(render)}</div>}
      {ended.length > 0 && (
        <section className="completed-tasks">
          <h2>已结束</h2>
          {ended.map(render)}
        </section>
      )}
      {!flows.length && (
        <div className="workspace-empty">
          <ListChecks size={36} aria-hidden="true" />
          <h2>暂无任务</h2>
        </div>
      )}
    </div>
  );
}
