import { useEffect, useState } from 'react';
import {
  Archive,
  BrushCleaning,
  ChevronRight,
  FileSliders,
  HardDrive,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { shortPath } from '../shared/presentation';
import { bytes, call } from '../shared/api';
import { Empty, VirtualList } from '../shared/components';
import { TaskProgress } from '../shared/TaskProgress';
import { RuleEditor } from './RuleEditor';
import type { CacheTarget, Job, Overview, Plan, Rule } from '../shared/types';

export function Cleanup({
  active,
  overview,
  run,
  refresh,
  busy,
  jobs,
  preview,
  confirm,
}: {
  active: boolean;
  overview: Overview;
  run: (operation: () => Promise<unknown>) => void;
  refresh: () => void;
  busy: boolean;
  jobs: Job[];
  preview: { id: string; value: Plan } | null;
  confirm: (value: Plan) => void;
}) {
  const [targets, setTargets] = useState<CacheTarget[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'cache' | 'rules'>('cache');
  const [selection, setSelection] = useState('');
  const [edit, setEdit] = useState<Rule | null>(null);
  const [request, setRequest] = useState<{ id: string; key: string } | null>(null);
  const [starting, setStarting] = useState(false);
  async function discover() {
    setLoading(true);
    try {
      setTargets(await call('cache.list'));
      setLoaded(true);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (active && !loaded && !loading) run(discover);
  }, [active]);
  const sources = tab === 'cache' ? targets : overview.rules;
  const selected = sources.find((item) => item.id === selection) ?? sources[0];
  const sourceKey = tab + ':' + (selected?.id ?? '');
  const plan = request?.key === sourceKey && request.id === preview?.id ? preview.value : null;
  const job = request?.key === sourceKey ? jobs.find((item) => item.id === request.id) : null;
  const analyzing = starting || (!!job && ['queued', 'running'].includes(job.state));
  const target = tab === 'cache' ? targets.find((item) => item.id === selected?.id) : null;
  const rule = tab === 'rules' ? overview.rules.find((item) => item.id === selected?.id) : null;
  async function analyze() {
    if (!selected || busy || starting) return;
    setStarting(true);
    setRequest(null);
    try {
      const started = await call<{ jobId: string }>(
        tab === 'cache' ? 'cache.preview' : 'rules.preview',
        { id: selected.id },
      );
      setRequest({ id: started.jobId, key: sourceKey });
    } finally {
      setStarting(false);
    }
  }
  const labels: Record<string, string> = {
    files: '临时与浏览器',
    download: '下载缓存',
    prune: '未使用缓存',
    shared: '共享依赖',
  };
  function sourceButton(source: CacheTarget | Rule) {
    return (
      <button
        className={'cleanup-source ' + (selected?.id === source.id ? 'selected' : '')}
        key={source.id}
        aria-pressed={selected?.id === source.id}
        onClick={() => setSelection(source.id)}
      >
        {'roots' in source ? (
          <FileSliders size={18} />
        ) : source.kind === 'files' ? (
          <HardDrive size={18} />
        ) : (
          <Archive size={18} />
        )}
        <span className="record-name">
          <strong>{source.name}</strong>
          {request?.key === tab + ':' + source.id && preview?.id === request.id && (
            <small>已分析</small>
          )}
        </span>
        <ChevronRight size={16} />
      </button>
    );
  }
  return (
    <div className="page-body cleanup-page">
      <div className="page-heading">
        <h1>清理</h1>
        <div className="actions">
          {tab === 'cache' ? (
            <button disabled={loading || analyzing} onClick={() => run(discover)}>
              <RefreshCw size={17} />
              刷新
            </button>
          ) : (
            <button
              className="primary"
              onClick={() =>
                setEdit({
                  id: '',
                  name: '',
                  roots: [],
                  pattern: '*',
                  extension: '',
                  minSize: 0,
                  maxSize: null,
                  olderDays: null,
                  exclusions: [],
                })
              }
            >
              <Plus size={17} />
              新建规则
            </button>
          )}
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="清理来源">
        {(['cache', 'rules'] as const).map((value) => (
          <button
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? 'selected' : ''}
            key={value}
            onClick={() => {
              setTab(value);
              setSelection('');
            }}
          >
            {value === 'cache' ? '缓存' : '整理规则'}
          </button>
        ))}
      </div>
      <div className="cleanup-workspace">
        {!sources.length ? (
          <div className="workspace-empty cleanup-placeholder">
            {tab === 'rules' ? (
              <FileSliders size={36} aria-hidden="true" />
            ) : (
              <BrushCleaning size={36} aria-hidden="true" />
            )}
            <h2 role="status">
              {tab === 'rules'
                ? '暂无整理规则'
                : loading
                  ? '正在查找缓存…'
                  : loaded
                    ? '未发现缓存'
                    : '未能读取缓存'}
            </h2>
          </div>
        ) : (
          <>
            <aside className="cleanup-sources" aria-label="清理来源列表">
              {tab === 'cache' ? (
                <>
                  {loading && <p role="status">正在查找缓存…</p>}
                  {Object.entries(labels).map(([kind, label]) => {
                    const items = targets.filter((item) => item.kind === kind);
                    if (!items.length) return null;
                    return kind === 'shared' ? (
                      <details className="advanced-sources" key={kind}>
                        <summary>{label}</summary>
                        {items.map(sourceButton)}
                      </details>
                    ) : (
                      <section key={kind}>
                        <h2>{label}</h2>
                        {items.map(sourceButton)}
                      </section>
                    );
                  })}
                </>
              ) : (
                <>{overview.rules.map(sourceButton)}</>
              )}
            </aside>
            <section className="cleanup-preview">
              {selected ? (
                <>
                  <div className="section-heading">
                    <h2>{selected.name}</h2>
                    <div className="actions">
                      {rule && (
                        <>
                          <button
                            className="icon-button"
                            aria-label="编辑规则"
                            onClick={() => setEdit(rule)}
                          >
                            <Pencil size={17} />
                          </button>
                          <button
                            className="icon-button danger-text"
                            aria-label={'删除规则 ' + rule.name}
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                await call('rules.delete', { id: rule.id });
                                setRequest(null);
                                refresh();
                              })
                            }
                          >
                            <Trash2 size={17} />
                          </button>
                        </>
                      )}
                      <button
                        className={plan ? '' : 'primary'}
                        disabled={busy || analyzing}
                        onClick={() => run(analyze)}
                      >
                        <Search size={17} />
                        {analyzing ? '正在分析' : plan ? '重新分析' : '分析'}
                      </button>
                    </div>
                  </div>
                  <div className="preview-source-path path-wrap">
                    {target?.root ?? rule?.roots.join('\n')}
                  </div>
                  {analyzing ? (
                    <div className="preview-progress">
                      {job && <TaskProgress job={job} />}
                      <p className="path muted">{job?.phase ?? '正在准备…'}</p>
                    </div>
                  ) : plan ? (
                    <>
                      {plan.kind === 'files' ? (
                        <>
                          <div className="feature-metrics">
                            <div>
                              <span>可处理项目</span>
                              <strong>
                                {plan.plan.items
                                  .filter((item) => !item.error)
                                  .length.toLocaleString()}
                              </strong>
                            </div>
                            <div>
                              <span>预计可清理</span>
                              <strong>
                                {bytes(
                                  plan.plan.items
                                    .filter((item) => !item.error)
                                    .reduce((sum, item) => sum + item.allocated, 0),
                                )}
                              </strong>
                            </div>
                          </div>
                          <VirtualList
                            items={plan.plan.items}
                            rowHeight={64}
                            label="清理预览清单"
                            className="cleanup-preview-list"
                            render={(item) => (
                              <div className="plan-row">
                                <div className="record-name">
                                  <span className="path" title={item.path}>
                                    {shortPath(
                                      item.path,
                                      rule?.roots ?? (target?.root ? [target.root] : []),
                                    )}
                                  </span>
                                  {item.error && (
                                    <small className="error-text ellipsis" title={item.error}>
                                      {item.error}
                                    </small>
                                  )}
                                </div>
                                <span className="number">
                                  {item.error ? '跳过' : bytes(item.allocated)}
                                </span>
                              </div>
                            )}
                          />
                          {!plan.plan.items.length && <Empty>没有符合条件的文件</Empty>}
                          {plan.plan.warnings.map((warning) => (
                            <p className="notice" key={warning}>
                              {warning}
                            </p>
                          ))}
                        </>
                      ) : (
                        <div className="tool-preview">
                          <Archive size={32} />
                          <h3>{plan.plan.target.name}</h3>
                          <p>{plan.plan.target.impact}</p>
                          <p className="muted">由工具执行，无法预先统计可释放空间。</p>
                        </div>
                      )}
                      <div className="preview-actions">
                        <button
                          className="primary"
                          disabled={
                            busy ||
                            (plan.kind === 'files' && !plan.plan.items.some((item) => !item.error))
                          }
                          onClick={() => confirm(plan)}
                        >
                          继续确认
                          <ChevronRight size={17} />
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="preview-empty">
                      <BrushCleaning size={36} strokeWidth={1.2} />
                      <p>
                        {job?.state === 'cancelled'
                          ? '分析已取消'
                          : job?.state === 'failed'
                            ? '分析失败，可重新分析'
                            : '待分析'}
                      </p>
                      {target?.impact && <p className="muted">{target.impact}</p>}
                    </div>
                  )}
                </>
              ) : (
                <Empty>选择清理来源</Empty>
              )}
            </section>
          </>
        )}
      </div>
      {edit && (
        <RuleEditor
          rule={edit}
          close={() => setEdit(null)}
          saved={() => {
            setRequest(null);
            refresh();
          }}
          run={run}
        />
      )}
    </div>
  );
}
