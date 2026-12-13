import { shortPath } from '../shared/presentation';
import { useEffect, useRef, useState } from 'react';
import {
  CheckCheck,
  ChevronRight,
  Copy,
  FolderOpen,
  Play,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { bridge, bytes, call, filename } from '../shared/api';
import { Empty, Pager } from '../shared/components';
import { ActionMenu } from '../shared/Overlays';
import type { DuplicateResult, Overview } from '../shared/types';

export function DuplicateFiles({
  overview,
  openAnalysis,
  version,
  run,
  busy,
}: {
  overview: Overview;
  openAnalysis: () => void;
  version: number;
  run: (operation: () => Promise<unknown>) => void;
  busy: boolean;
}) {
  const [result, setResult] = useState<DuplicateResult>({
    session: '',
    count: 0,
    recoverable: 0,
    rows: [],
    skipped: [],
  });
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [online, setOnline] = useState(false);
  const [estimate, setEstimate] = useState({ files: 0, download: 0 });
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const loadedPage = useRef({ session: '', offset: -1 });
  useEffect(() => {
    let active = true;
    run(async () => {
      const value = await call<DuplicateResult>('duplicates.list', { offset });
      if (active) {
        const newSession = loadedPage.current.session !== value.session;
        const newPage = newSession || loadedPage.current.offset !== offset;
        loadedPage.current = { session: value.session, offset };
        if ((newSession && offset > 0) || (offset >= value.count && offset > 0)) {
          setOffset(0);
          return;
        }
        setResult(value);
        if (newPage) {
          setSelected(new Set());
          setExpanded(new Set(value.rows[0] ? [value.rows[0].id] : []));
        }
      }
    });
    return () => {
      active = false;
    };
  }, [version, offset]);
  useEffect(() => {
    let active = true;
    setEstimate({ files: 0, download: 0 });
    if (overview.current)
      run(async () => {
        const value = await call<typeof estimate>('duplicates.estimate');
        if (active) setEstimate(value);
      });
    return () => {
      active = false;
    };
  }, [overview.current?.id]);
  function suggest() {
    setSelected(
      new Set(
        result.rows.flatMap((group) =>
          group.files.filter((file) => file.path !== group.suggestedKeep).map((file) => file.path),
        ),
      ),
    );
  }
  function preview(action: string) {
    run(() => call('operations.plan', { action, paths: [...selected], duplicateSelection: true }));
  }
  const selectedBytes = result.rows
    .flatMap((group) => group.files)
    .filter((file) => selected.has(file.path))
    .reduce((sum, file) => sum + file.allocated, 0);
  if (!overview.current || overview.current.imported)
    return (
      <div className="page-body duplicates-page">
        <div className="page-heading">
          <h1>重复文件</h1>
        </div>
        <div className="workspace-empty">
          <Copy aria-hidden="true" size={36} />
          <h2>{overview.current?.imported ? '导入快照无法校验文件内容' : '先选择要检查的磁盘'}</h2>
          <button className="primary" onClick={openAnalysis}>
            前往空间分析
          </button>
        </div>
      </div>
    );
  return (
    <div className="page-body duplicates-page">
      <div className="page-heading">
        <h1>重复文件</h1>
        <div className="actions">
          {overview.current && (
            <span className="muted path" title={overview.current.roots.join('、')}>
              {overview.current.roots.map((root) => shortPath(root)).join('、')}
            </span>
          )}
          <button
            className="primary"
            disabled={!overview.current || busy || overview.current.imported}
            onClick={() => run(() => call('duplicates.start', { downloadOnline: online }))}
          >
            <Play size={17} />
            校验内容
          </button>
        </div>
      </div>
      {result.session && (
        <div className="feature-metrics">
          <div>
            <span>重复组</span>
            <strong>{result.count.toLocaleString()}</strong>
          </div>
          <div>
            <span>预计可清理</span>
            <strong>{bytes(result.recoverable)}</strong>
          </div>
          {selected.size > 0 && (
            <div>
              <span>已选 {selected.size} 项</span>
              <strong>{bytes(selectedBytes)}</strong>
            </div>
          )}
        </div>
      )}
      {estimate.files > 0 && (
        <label className="check-label notice">
          <input
            type="checkbox"
            checked={online}
            onChange={(event) => setOnline(event.target.checked)}
          />
          下载并校验 {estimate.files.toLocaleString()} 个在线文件，预计下载{' '}
          {bytes(estimate.download)}
        </label>
      )}
      {result.rows.length > 0 && (
        <div className="duplicate-toolbar">
          <button disabled={!result.rows.length || busy} onClick={suggest}>
            <CheckCheck size={17} />
            按建议选择本页
          </button>
          {selected.size > 0 && (
            <>
              <button onClick={() => setSelected(new Set())}>清空选择</button>
              <button
                className="primary push-right"
                disabled={busy}
                onClick={() => preview('recycle')}
              >
                <Trash2 size={17} />
                预览清理
              </button>
              <ActionMenu
                items={[
                  {
                    label: '永久删除',
                    danger: true,
                    disabled: busy,
                    onSelect: () => preview('delete'),
                  },
                ]}
              />
            </>
          )}
        </div>
      )}
      <div className="duplicate-groups">
        {result.rows.map((group) => (
          <section className="duplicate-group" key={group.id}>
            <button
              className="duplicate-heading"
              aria-expanded={expanded.has(group.id)}
              onClick={() =>
                setExpanded((value) => {
                  const next = new Set(value);
                  if (next.has(group.id)) next.delete(group.id);
                  else next.add(group.id);
                  return next;
                })
              }
            >
              <ChevronRight
                className={expanded.has(group.id) ? 'expanded-chevron' : ''}
                size={17}
              />
              <Copy size={18} />
              <span className="record-name">
                <strong className="ellipsis">{filename(group.suggestedKeep)}</strong>
                <small>
                  {group.files.length} 份 · 每份 {bytes(group.size)}
                </small>
              </span>
              <span className="duplicate-recoverable">
                <small>可清理</small>
                <strong>{bytes(group.recoverable)}</strong>
              </span>
            </button>
            {expanded.has(group.id) && (
              <div className="duplicate-contents">
                {group.files.map((file) => {
                  const checked = selected.has(file.path);
                  const lastCopy =
                    !checked && group.files.filter((item) => !selected.has(item.path)).length === 1;
                  return (
                    <div className="duplicate-file" key={file.path}>
                      <input
                        type="checkbox"
                        aria-label={'选择 ' + file.path}
                        checked={checked}
                        disabled={lastCopy || busy}
                        title={lastCopy ? '每组至少保留一份' : undefined}
                        onChange={(event) =>
                          setSelected((value) => {
                            const next = new Set(value);
                            if (event.target.checked) next.add(file.path);
                            else next.delete(file.path);
                            return next;
                          })
                        }
                      />
                      <div className="record-name">
                        <span className="path" title={file.path}>
                          {file.path}
                        </span>
                        <div className="file-indicators">
                          {file.path === group.suggestedKeep && (
                            <span>
                              <ShieldCheck size={14} />
                              建议保留
                            </span>
                          )}
                          {file.links > 1 && <small>{file.links} 个硬链接</small>}
                        </div>
                      </div>
                      <span className="number">{bytes(file.allocated)}</span>
                      <button
                        className="icon-button"
                        aria-label="定位文件"
                        title="定位文件"
                        onClick={() => run(() => bridge().reveal(file.path))}
                      >
                        <FolderOpen size={16} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label="复制路径"
                        title="复制路径"
                        onClick={() => run(() => bridge().copy(file.path))}
                      >
                        <Copy size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ))}
        {result.count === 0 && (
          <Empty>{result.session ? '未发现重复文件' : '按文件内容校验，至少保留一份'}</Empty>
        )}
      </div>
      {result.count > 50 && (
        <Pager offset={offset} count={result.count} onChange={setOffset} size={50} />
      )}
      {result.skipped.length > 0 && (
        <details className="issues">
          <summary>跳过的项目（最多显示 50 项）</summary>
          {result.skipped.map((line, index) => (
            <p className="path" key={index} title={line}>
              {line}
            </p>
          ))}
        </details>
      )}
    </div>
  );
}
