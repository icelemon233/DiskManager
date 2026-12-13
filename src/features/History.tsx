import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRightLeft,
  ArrowDown,
  ArrowUpRight,
  Download,
  FolderOpen,
  Pin,
  RefreshCw,
  Trash2,
  Pencil,
  Minus,
} from 'lucide-react';
import { shortPath, recordTime, trendPositions } from '../shared/presentation';
import { bridge, bytes, call, date, filename } from '../shared/api';
import { Empty, Modal, Pager, Select, VirtualList } from '../shared/components';
import { ActionMenu } from '../shared/Overlays';
import type { DiffRow, Snapshot } from '../shared/types';

const scopeKey = (record: Snapshot) =>
  [...record.roots]
    .map((root) => root.toLowerCase().replace(/\\+$/, ''))
    .sort()
    .join('|');
const changeLabels: Record<string, string> = {
  added: '新增',
  removed: '移除',
  changed: '变化',
  moved: '移动 / 重命名',
};

function Trend({
  records,
  selected,
  toggle,
}: {
  records: Snapshot[];
  selected: string[];
  toggle: (id: string) => void;
}) {
  const ordered = [...records].sort((a, b) => a.created - b.created);
  const points = trendPositions(ordered);
  const minimum = Math.min(...ordered.map((record) => record.allocated));
  const maximum = Math.max(...ordered.map((record) => record.allocated));
  const first = ordered[0]?.created ?? 0;
  const last = ordered.at(-1)?.created ?? first;
  return (
    <section className="history-trend">
      <div className="section-heading">
        <h2>历次扫描占用</h2>
        <span className="muted">{ordered.length} 次扫描</span>
      </div>
      {ordered.length ? (
        <div className="trend-chart" aria-label="历史扫描实际占用趋势">
          <div className="trend-axis">
            <span>{bytes(maximum)}</span>
            <span>{bytes(minimum)}</span>
          </div>
          <div className="trend-viewport">
            <div className="trend-plot" style={{ minWidth: Math.max(340, ordered.length * 34) }}>
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <path
                  className="trend-line"
                  d={points
                    .map((point, i) => (i ? 'L' : 'M') + ' ' + point.x + ' ' + point.y)
                    .join(' ')}
                />
              </svg>
              {points.map(({ record, x, y }) => (
                <button
                  key={record.id}
                  className={'trend-point ' + (selected.includes(record.id) ? 'selected' : '')}
                  style={{ left: x + '%', top: y + '%' }}
                  title={recordTime(record, ordered) + ' · ' + bytes(record.allocated)}
                  aria-label={
                    '选择扫描 ' + recordTime(record, ordered) + '，' + bytes(record.allocated)
                  }
                  aria-pressed={selected.includes(record.id)}
                  onClick={() => toggle(record.id)}
                >
                  <i />
                </button>
              ))}
              <div className="trend-dates">
                <span>{date(first)}</span>
                {last !== first && <span>{date(last)}</span>}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <Empty>完整扫描后自动保存记录</Empty>
      )}
    </section>
  );
}

export function History({
  version,
  run,
  openAnalysis,
}: {
  version: number;
  run: (operation: () => Promise<unknown>) => void;
  openAnalysis: () => void;
}) {
  const [records, setRecords] = useState<Snapshot[]>([]);
  const [scope, setScope] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [diff, setDiff] = useState<{ count: number; rows: DiffRow[] } | null>(null);
  const [offset, setOffset] = useState(0);
  const [pair, setPair] = useState<string[] | null>(null);
  const [rename, setRename] = useState<Snapshot | null>(null);
  const [label, setLabel] = useState('');
  const [remove, setRemove] = useState<Snapshot | null>(null);
  const [saving, setSaving] = useState(false);
  const comparison = useRef<HTMLElement>(null);
  const [failed, setFailed] = useState(false);
  async function refresh() {
    setRecords(await call<Snapshot[]>('history.list'));
  }
  useEffect(() => {
    let active = true;
    run(async () => {
      const value = await call<Snapshot[]>('history.list');
      if (active) setRecords(value);
    });
    return () => {
      active = false;
    };
  }, [version]);
  const scopes = [
    ...new Map(
      records.map((record) => [
        scopeKey(record),
        { value: scopeKey(record), label: record.roots.join('、') },
      ]),
    ).values(),
  ];
  const currentScope = scopes.some((value) => value.value === scope)
    ? scope
    : (scopes[0]?.value ?? '');
  const visible = useMemo(
    () => records.filter((record) => scopeKey(record) === currentScope),
    [records, currentScope],
  );
  const activeSelection = selected.filter((id) => visible.some((record) => record.id === id));
  const compared = pair?.map((id) => visible.find((record) => record.id === id));
  const older = compared?.[0],
    newer = compared?.[1];
  const delta = older && newer ? newer.allocated - older.allocated : 0;
  const ChangeIcon = delta > 0 ? ArrowUpRight : delta < 0 ? ArrowDownRight : Minus;
  function toggle(id: string) {
    setPair(null);
    setOffset(0);
    setSelected((value) =>
      value.includes(id)
        ? value.filter((item) => item !== id)
        : [...value.filter((item) => visible.some((record) => record.id === item)).slice(-1), id],
    );
  }
  useEffect(() => {
    setDiff(null);
    setFailed(false);
    if (!older || !newer) return;
    let active = true;
    call<{ count: number; rows: DiffRow[] }>('history.diff', {
      older: older.id,
      newer: newer.id,
      offset,
    })
      .then((value) => {
        if (active) setDiff(value);
      })
      .catch((error) => {
        if (active) {
          setFailed(true);
          run(() => Promise.reject(error));
        }
      });
    return () => {
      active = false;
    };
  }, [pair, older?.id, newer?.id, offset]);
  useEffect(() => {
    if (!pair || !comparison.current) return;
    comparison.current.focus({ preventScroll: true });
    comparison.current.scrollIntoView({ block: 'nearest' });
  }, [pair]);
  const largestDelta = Math.max(1, ...(diff?.rows.map((row) => Math.abs(row.delta)) ?? []));
  return (
    <div className="page-body history-page">
      <div className="page-heading">
        <h1>历史对比</h1>
        <div className="actions">
          {scopes.length > 0 && (
            <Select
              label="历史扫描范围"
              value={currentScope}
              options={scopes}
              onChange={(value) => {
                setScope(value);
                setSelected([]);
                setPair(null);
                setOffset(0);
              }}
            />
          )}
          <button onClick={() => run(() => bridge().import())}>
            <FolderOpen size={17} />
            打开快照
          </button>
          <button className="icon-button" aria-label="刷新历史" onClick={() => run(refresh)}>
            <RefreshCw size={17} />
          </button>
        </div>
      </div>
      {!visible.length ? (
        <div className="workspace-empty">
          <ArrowRightLeft size={36} aria-hidden="true" />
          <h2>暂无扫描记录</h2>
          <button className="primary" onClick={openAnalysis}>
            前往空间分析
          </button>
        </div>
      ) : (
        <>
          <Trend records={visible} selected={activeSelection} toggle={toggle} />
          <div className="history-workspace">
            <section className="history-records">
              <div className="section-heading">
                <h2>扫描记录</h2>
                <span aria-live="polite" className="muted push-right">
                  {activeSelection.length === 0
                    ? '选择两次扫描'
                    : `已选 ${activeSelection.length}/2`}
                </span>
                <button
                  className="primary"
                  disabled={activeSelection.length !== 2}
                  onClick={() => {
                    setPair(
                      visible
                        .filter((record) => activeSelection.includes(record.id))
                        .sort((a, b) => a.created - b.created)
                        .map((record) => record.id),
                    );
                    setOffset(0);
                  }}
                >
                  <ArrowRightLeft size={16} />
                  比较所选
                </button>
              </div>
              <VirtualList
                items={visible}
                rowHeight={80}
                label="历史扫描记录"
                render={(record) => (
                  <div
                    className={
                      'history-record ' + (activeSelection.includes(record.id) ? 'selected' : '')
                    }
                  >
                    <input
                      type="checkbox"
                      aria-label={'比较 ' + record.label + ' ' + recordTime(record, visible)}
                      checked={activeSelection.includes(record.id)}
                      onChange={() => toggle(record.id)}
                    />
                    <div className="record-name">
                      <strong className="ellipsis" title={record.label}>
                        {record.pinned && <Pin size={13} />}
                        <span className="ellipsis">
                          {record.roots.length === 1 &&
                          (record.label === record.roots[0] ||
                            record.label === `导入 · ${record.roots[0]}`)
                            ? filename(record.roots[0])
                            : record.label}
                        </span>
                      </strong>
                      <small>{recordTime(record, visible)}</small>
                    </div>
                    <span className="number">{bytes(record.allocated)}</span>
                    <ActionMenu
                      label="操作"
                      items={[
                        {
                          label: '查看扫描',
                          icon: <FolderOpen size={16} />,
                          onSelect: () =>
                            run(async () => {
                              await call('history.open', { id: record.id });
                              openAnalysis();
                            }),
                        },
                        {
                          label: '重命名',
                          icon: <Pencil size={16} />,
                          onSelect: () => {
                            setRename(record);
                            setLabel(record.label);
                          },
                        },
                        {
                          label: record.pinned ? '取消固定' : '固定记录',
                          icon: <Pin size={16} />,
                          onSelect: () =>
                            run(async () => {
                              await call('history.update', {
                                id: record.id,
                                pinned: !record.pinned,
                              });
                              await refresh();
                            }),
                        },
                        {
                          label: '导出快照',
                          icon: <Download size={16} />,
                          onSelect: () =>
                            run(() => bridge().export('snapshot', { snapshot: record.id })),
                        },
                        {
                          label: '移除历史记录',
                          icon: <Trash2 size={16} />,
                          danger: true,
                          onSelect: () => setRemove(record),
                        },
                      ]}
                    />
                  </div>
                )}
              />
            </section>
            <section
              ref={comparison}
              aria-label="对比结果"
              tabIndex={-1}
              className="diff-section"
              hidden={!older || !newer}
            >
              {older && newer ? (
                <>
                  <div className="diff-overview">
                    <div>
                      <span className="muted">净变化</span>
                      <strong className={delta > 0 ? 'growth' : delta < 0 ? 'reduction' : ''}>
                        <ChangeIcon size={24} />
                        {delta > 0 ? '+' : ''}
                        {bytes(delta)}
                      </strong>
                    </div>
                    <div className="diff-pair">
                      <span>{recordTime(older, visible)}</span>
                      <ArrowDown size={16} aria-label="至" />
                      <span>{recordTime(newer, visible)}</span>
                    </div>
                  </div>
                  <div className="diff-row table-head">
                    <span>变化</span>
                    <span>路径</span>
                    <span className="number">占用变化</span>
                  </div>
                  <VirtualList
                    items={diff?.rows ?? []}
                    rowHeight={64}
                    label="扫描差异"
                    render={(row) => (
                      <div className="diff-row">
                        <span className={'status-label ' + row.kind}>{changeLabels[row.kind]}</span>
                        <div className="record-name">
                          <span className="path" aria-label={row.path} title={row.path}>
                            {shortPath(row.path, older.roots)}
                          </span>
                          {row.oldPath && row.oldPath !== row.path && (
                            <small className="path" title={row.oldPath}>
                              原路径 {shortPath(row.oldPath, older.roots)}
                            </small>
                          )}
                        </div>
                        <div className={'delta-value ' + (row.delta > 0 ? 'growth' : 'reduction')}>
                          <span className="number">
                            {row.delta > 0 ? '+' : ''}
                            {bytes(row.delta)}
                          </span>
                          <i style={{ width: (Math.abs(row.delta) / largestDelta) * 100 + '%' }} />
                        </div>
                      </div>
                    )}
                  />
                  {failed ? (
                    <Empty>比较失败，请重新选择或重试</Empty>
                  ) : !diff ? (
                    <Empty>正在比较…</Empty>
                  ) : (
                    diff.count === 0 && <Empty>未发现差异</Empty>
                  )}
                  {diff && diff.count > 0 && (
                    <Pager count={diff.count} offset={offset} onChange={setOffset} />
                  )}
                </>
              ) : (
                <Empty>选择两次扫描进行比较</Empty>
              )}
            </section>
          </div>
        </>
      )}
      {rename && (
        <Modal
          title="记录名称"
          onClose={() => {
            if (!saving) setRename(null);
          }}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setSaving(true);
              run(async () => {
                try {
                  await call('history.update', { id: rename.id, label });
                  await refresh();
                  setRename(null);
                } finally {
                  setSaving(false);
                }
              });
            }}
          >
            <label className="field">
              <input
                aria-label="记录名称"
                autoFocus
                required
                maxLength={200}
                value={label}
                onChange={(event) => setLabel(event.target.value)}
              />
            </label>
            <div className="modal-actions">
              <button type="button" disabled={saving} onClick={() => setRename(null)}>
                取消
              </button>
              <button type="submit" className="primary" disabled={saving}>
                保存
              </button>
            </div>
          </form>
        </Modal>
      )}
      {remove && (
        <Modal
          title="移除历史记录"
          onClose={() => {
            if (!saving) setRemove(null);
          }}
        >
          <p>
            {remove.label} · {recordTime(remove, visible)}
          </p>
          <p>将删除这份本地快照。</p>
          <div className="modal-actions">
            <button disabled={saving} onClick={() => setRemove(null)}>
              取消
            </button>
            <button
              className="danger"
              disabled={saving}
              onClick={() => {
                setSaving(true);
                run(async () => {
                  try {
                    await call('history.update', { id: remove.id, delete: true });
                    await refresh();
                    setRemove(null);
                  } finally {
                    setSaving(false);
                  }
                });
              }}
            >
              移除记录
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
