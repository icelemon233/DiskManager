import { useEffect, useState } from 'react';
import {
  BrushCleaning,
  Check,
  CircleAlert,
  Clock3,
  FileCheck,
  MoveRight,
  Pencil,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { shortPath } from '../shared/presentation';
import { actionLabels, call } from '../shared/api';
import { Empty, VirtualList } from '../shared/components';

import type { OperationLog } from '../shared/types';
const resultLabels: Record<string, string> = {
  complete: '完成',
  skipped: '跳过',
  failed: '失败',
  partial: '部分完成',
  interrupted: '已中断',
  cancelled: '已取消',
  running: '进行中',
  queued: '等待中',
};
function StateIcon({ state }: { state: string }) {
  const Icon =
    state === 'complete'
      ? Check
      : ['failed', 'partial', 'interrupted'].includes(state)
        ? CircleAlert
        : state === 'cancelled'
          ? X
          : Clock3;
  return <Icon size={17} className={'state-icon ' + state} />;
}
export function OperationHistory({
  version,
  run,
}: {
  version: number;
  run: (operation: () => Promise<unknown>) => void;
}) {
  const [records, setRecords] = useState<OperationLog[]>([]);
  async function refresh() {
    setRecords(await call('operations.history'));
  }
  useEffect(() => {
    let active = true;
    run(async () => {
      const value = await call<OperationLog[]>('operations.history');
      if (active) setRecords(value);
    });
    return () => {
      active = false;
    };
  }, [version]);
  const groups = new Map<string, OperationLog[]>();
  for (const record of [...records].sort((a, b) => b.time - a.time)) {
    const day = new Date(record.time).toLocaleDateString();
    groups.set(day, [...(groups.get(day) ?? []), record]);
  }
  return (
    <div className="page-body operations-page">
      <div className="page-heading">
        <h1>操作记录</h1>
        <button onClick={() => run(refresh)}>
          <RefreshCw size={17} />
          刷新
        </button>
      </div>
      <div className="operation-list">
        {[...groups].map(([day, items]) => (
          <section className="operation-day" key={day}>
            <h2>{day}</h2>
            {items.map((record) => {
              const ActionIcon =
                record.action === 'move'
                  ? MoveRight
                  : record.action === 'rename'
                    ? Pencil
                    : ['delete', 'recycle'].includes(record.action)
                      ? Trash2
                      : record.action.includes('cache')
                        ? BrushCleaning
                        : FileCheck;
              const results = record.results ?? [];
              const complete = results.filter((item) => item.state === 'complete').length;
              const state = results.some((item) => item.state === 'running')
                ? 'running'
                : results.some((item) => item.state === 'failed')
                  ? 'failed'
                  : results.some((item) => item.state === 'interrupted')
                    ? 'interrupted'
                    : results.some((item) => item.state !== 'complete')
                      ? 'partial'
                      : 'complete';
              return (
                <details className="operation-record" key={record.id}>
                  <summary>
                    <ActionIcon size={18} />
                    <strong>
                      {actionLabels[record.action] ?? record.action}
                      {record.name && ' · ' + record.name}
                    </strong>
                    <span className={'operation-state ' + state}>
                      <StateIcon state={state} />
                      {state !== 'complete' && (resultLabels[state] ?? state) + ' · '}
                      {results.length ? complete + ' / ' + results.length + ' 项完成' : '完成'}
                    </span>
                    <time>{new Date(record.time).toLocaleTimeString()}</time>
                  </summary>
                  {record.root && <p className="path-wrap">{record.root}</p>}
                  {record.output && <pre>{record.output}</pre>}
                  {!!results.length && (
                    <VirtualList
                      items={results}
                      rowHeight={72}
                      style={{ height: Math.min(360, results.length * 72) }}
                      label="逐项操作结果"
                      render={(result) => (
                        <div className="operation-detail">
                          <span className={'status-label ' + result.state}>
                            {resultLabels[result.state] ?? result.state}
                          </span>
                          <div className="record-name">
                            <span className="path" title={result.path}>
                              {shortPath(result.path)}
                            </span>
                            {result.destination && (
                              <small className="path" title={result.destination}>
                                → {shortPath(result.destination)}
                              </small>
                            )}
                            {result.error && (
                              <small className="error-text" title={result.error}>
                                {result.error}
                              </small>
                            )}
                          </div>
                        </div>
                      )}
                    />
                  )}
                </details>
              );
            })}
          </section>
        ))}
      </div>
      {!records.length && <Empty>暂无操作记录</Empty>}
    </div>
  );
}
