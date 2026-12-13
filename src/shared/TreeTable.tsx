import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type ReactNode,
} from 'react';
import { ChevronDown, ChevronRight, Columns3, File, Folder } from 'lucide-react';
import { shortPath } from './presentation';
import { bytes, call, date } from './api';
import { readViewPreference, saveViewPreference } from './viewPreferences';
import { Empty, Modal, Pager } from './components';
import type { Entry, Query, QueryResult } from './types';

interface TreeRow {
  entry: Entry;
  depth: number;
  parentSize: number;
  parentAllocated: number;
}
const rowHeight = 40;
const columns = [
  { key: 'name', title: '名称', width: 290 },
  { key: 'percent', title: '父级占比', width: 112 },
  { key: 'allocated', title: '实际占用', width: 116 },
  { key: 'size', title: '文件大小', width: 116 },
  { key: 'count', title: '文件', width: 86 },
  { key: 'folders', title: '文件夹', width: 78 },
  { key: 'modified', title: '修改时间', width: 168 },
  { key: 'attributes', title: '属性', width: 130 },
];
function attributes(entry: Entry) {
  const value = entry.file.attributes;
  return [
    [1, '只读'],
    [2, '隐藏'],
    [4, '系统'],
    [0x800, '压缩'],
    [0x200, '稀疏'],
  ]
    .filter(([mask]) => (value & Number(mask)) !== 0)
    .map(([, label]) => label)
    .concat(entry.file.links > 1 ? ['硬链接'] : [], entry.file.onlineOnly ? ['云端'] : [])
    .join(' · ');
}
function savedColumns() {
  try {
    const value = JSON.parse(readViewPreference('disk-table-columns') || 'null');
    if (value && Array.isArray(value.visible) && value.widths && typeof value.widths === 'object')
      return {
        visible: columns.filter((item) => value.visible.includes(item.key)).map((item) => item.key),
        widths: Object.fromEntries(
          columns.flatMap(({ key }) => {
            const width = value.widths[key];
            return typeof width === 'number' && Number.isFinite(width) && width > 0
              ? [[key, width]]
              : [];
          }),
        ) as Record<string, number>,
      };
  } catch {
    /* Use readable defaults when a preference cannot be decoded. */
  }
  return {
    visible: columns
      .filter((column) => !['modified', 'attributes'].includes(column.key))
      .map((column) => column.key),
    widths: {} as Record<string, number>,
  };
}

export function TreeTable({
  roots,
  indexId,
  revision,
  query,
  filesMode,
  changeMode,
  metric,
  totals,
  selected,
  setSelected,
  onSelect,
  onOpen,
  onSort,
  run,
  actions,
}: {
  roots: string[];
  indexId: string;
  revision: number;
  query: Query;
  filesMode: boolean;
  changeMode: (files: boolean) => void;
  metric: 'allocated' | 'size';
  totals: { size: number; allocated: number };
  selected: Set<string>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
  onSelect: (entry: Entry) => void;
  onOpen: (entry: Entry) => void;
  onSort: (column: string) => void;
  run: (operation: () => Promise<unknown>) => void;
  actions?: ReactNode;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(roots));
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState<{ count: number; rows: TreeRow[] }>({ count: 0, rows: [] });
  const [loading, setLoading] = useState(false);
  const [settings, setSettings] = useState(savedColumns);
  const [chooser, setChooser] = useState(false);
  const [viewport, setViewport] = useState({ top: 0, height: 320, width: 0 });
  const container = useRef<HTMLDivElement>(null);
  const drag = useRef<{ key: string; pointer: number; x: number; width: number } | null>(null);
  const rootKey = roots.join('|');
  const queryKey = JSON.stringify(
    filesMode ? query : { sort: query.sort, descending: query.descending },
  );
  const expandKey = [...expanded].sort().join('|');
  useEffect(() => {
    setExpanded(new Set(roots));
  }, [rootKey]);
  useEffect(() => {
    setOffset(0);
    if (container.current) container.current.scrollTop = 0;
  }, [indexId, filesMode, queryKey]);
  useEffect(() => {
    saveViewPreference('disk-table-columns', JSON.stringify(settings));
  }, [settings]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    run(async () => {
      try {
        if (filesMode) {
          const value = await call<QueryResult>('query', {
            ...query,
            parent: null,
            filesOnly: true,
            offset,
            limit: 200,
          });
          if (active)
            setResult({
              count: value.count,
              rows: value.rows.map((entry) => ({
                entry,
                depth: 0,
                parentSize: totals.size,
                parentAllocated: totals.allocated,
              })),
            });
        } else {
          const value = await call<{ count: number; rows: TreeRow[] }>('tree', {
            expanded: [...expanded],
            sort: query.sort,
            descending: query.descending,
            offset,
            limit: 200,
          });
          if (active) setResult(value);
        }
      } catch (error) {
        if (active) {
          setResult({ count: 0, rows: [] });
          throw error;
        }
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [
    indexId,
    revision,
    filesMode,
    queryKey,
    expandKey,
    offset,
    totals.size,
    totals.allocated,
    run,
  ]);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setViewport((value) => ({
        ...value,
        height: element.clientHeight,
        width: element.clientWidth,
      })),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const visible = useMemo(
    () =>
      columns.filter(
        (column) =>
          column.key === 'name' ||
          (settings.visible.includes(column.key) &&
            !(filesMode && ['count', 'folders'].includes(column.key))),
      ),
    [settings.visible, filesMode],
  );
  const compact = viewport.width < 845;
  const widths: Record<string, number> = compact
    ? { name: filesMode ? 212 : 172, percent: 92, allocated: 96, size: 96, count: 70, folders: 72 }
    : {};
  const clampWidth = (key: string, value: number) =>
    Math.min(key === 'name' ? 8192 : 700, Math.max(key === 'name' ? 150 : 64, Math.round(value)));
  const width = (key: string, fallback: number) =>
    clampWidth(key, Number(settings.widths[key]) || widths[key] || fallback);
  function resize(key: string, pixels?: number) {
    setSettings((previous) => {
      const widths = { ...previous.widths };
      if (pixels === undefined) delete widths[key];
      else widths[key] = clampWidth(key, pixels);
      return { ...previous, widths };
    });
  }
  const grid = `28px ${visible
    .map((column) => {
      const min = width(column.key, column.width);
      return column.key === 'name' && !settings.widths[column.key]
        ? `minmax(${min}px,1fr)`
        : `${min}px`;
    })
    .join(' ')}`;
  const fullWidth = 28 + visible.reduce((sum, column) => sum + width(column.key, column.width), 0);
  const start = Math.max(0, Math.floor((viewport.top - rowHeight) / rowHeight) - 4);
  const end = Math.min(result.rows.length, start + Math.ceil(viewport.height / rowHeight) + 10);
  function toggle(path: string) {
    setExpanded((value) => {
      const next = new Set(value);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }
  function keyboard(event: React.KeyboardEvent, position: number) {
    const row = result.rows[position];
    if (
      event.key === 'ArrowRight' &&
      row.entry.file.directory &&
      !expanded.has(row.entry.file.path)
    ) {
      event.preventDefault();
      toggle(row.entry.file.path);
    }
    if (event.key === 'ArrowLeft' && expanded.has(row.entry.file.path)) {
      event.preventDefault();
      toggle(row.entry.file.path);
    }
    if (event.key === 'Enter') onOpen(row.entry);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = Math.max(
        0,
        Math.min(result.rows.length - 1, position + (event.key === 'ArrowDown' ? 1 : -1)),
      );
      onSelect(result.rows[next].entry);
      const element = container.current;
      if (
        element &&
        (next * rowHeight < element.scrollTop ||
          (next + 2) * rowHeight > element.scrollTop + element.clientHeight)
      )
        element.scrollTop = Math.max(0, next * rowHeight - element.clientHeight / 2);
      requestAnimationFrame(() =>
        container.current?.querySelector<HTMLElement>(`[data-position="${next}"]`)?.focus(),
      );
    }
  }
  function cell(row: TreeRow, key: string) {
    const entry = row.entry;
    const file = entry.file;
    if (key === 'name')
      return (
        <div
          className="tree-cell"
          style={{ paddingLeft: `min(${row.depth * (compact ? 12 : 16)}px, 46%)` }}
        >
          {!filesMode && file.directory ? (
            <button
              className="tree-toggle"
              tabIndex={-1}
              aria-label={`${expanded.has(file.path) ? '收起' : '展开'} ${file.name}`}
              aria-expanded={expanded.has(file.path)}
              onClick={(event) => {
                event.stopPropagation();
                toggle(file.path);
              }}
            >
              {expanded.has(file.path) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          ) : (
            !filesMode && <span className="tree-toggle-spacer" />
          )}
          {file.directory ? <Folder size={16} /> : <File size={16} />}
          <span className="file-identity">
            <span className="ellipsis" title={file.path}>
              {file.name}
            </span>
            {filesMode && (
              <small className="ellipsis" title={file.parent}>
                {shortPath(file.parent, roots)}
              </small>
            )}
          </span>
        </div>
      );
    if (key === 'percent') {
      const denominator = metric === 'allocated' ? row.parentAllocated : row.parentSize;
      const value = denominator
        ? ((metric === 'allocated' ? entry.totalAllocated : entry.totalSize) / denominator) * 100
        : 0;
      return (
        <div className="percent-cell">
          <i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
          <span>{value.toFixed(1)}%</span>
        </div>
      );
    }
    if (key === 'allocated')
      return <span className="number">{file.issue ? '—' : bytes(entry.totalAllocated)}</span>;
    if (key === 'size') return <span className="number">{bytes(entry.totalSize)}</span>;
    if (key === 'count') return <span className="number">{entry.fileCount.toLocaleString()}</span>;
    if (key === 'folders')
      return <span className="number">{entry.folderCount?.toLocaleString() ?? '—'}</span>;
    if (key === 'modified') return <span className="cell-date">{date(file.modified)}</span>;
    return (
      <span className="ellipsis" title={attributes(entry)}>
        {attributes(entry)}
      </span>
    );
  }
  return (
    <div className="tree-table" data-compact={compact} aria-busy={loading}>
      <div className="tree-table-toolbar">
        <div className="tabs">
          <button
            aria-pressed={!filesMode}
            className={!filesMode ? 'selected' : ''}
            onClick={() => changeMode(false)}
          >
            目录树
          </button>
          <button
            aria-pressed={filesMode}
            className={filesMode ? 'selected' : ''}
            onClick={() => changeMode(true)}
          >
            文件排行
          </button>
        </div>
        {actions}
        <button
          className="icon-button"
          title="选择显示列"
          aria-label="选择显示列"
          onClick={() => setChooser(true)}
        >
          <Columns3 size={16} />
        </button>
      </div>
      <div
        className="tree-table-scroll"
        ref={container}
        onScroll={(event) =>
          setViewport({
            top: event.currentTarget.scrollTop,
            height: event.currentTarget.clientHeight,
            width: event.currentTarget.clientWidth,
          })
        }
      >
        <div
          style={{ width: fullWidth, minWidth: '100%' }}
          role="treegrid"
          aria-label={filesMode ? '文件排行' : '目录统计'}
          aria-rowcount={result.count + 1}
        >
          <div
            className="tree-grid-row tree-grid-header"
            role="row"
            style={{ gridTemplateColumns: grid }}
          >
            <span role="columnheader">
              <input
                type="checkbox"
                aria-label="选择当前页"
                checked={
                  result.rows.length > 0 &&
                  result.rows.every((row) => selected.has(row.entry.file.path))
                }
                onChange={(event) =>
                  setSelected(
                    event.target.checked
                      ? new Set(result.rows.map((row) => row.entry.file.path))
                      : new Set(),
                  )
                }
              />
            </span>
            {visible.map((column) => (
              <div
                role="columnheader"
                className={
                  'tree-column' +
                  (['allocated', 'size', 'count', 'folders', 'percent'].includes(column.key)
                    ? ' numeric-column'
                    : '')
                }
                key={column.key}
                aria-sort={
                  query.sort === column.key
                    ? query.descending
                      ? 'descending'
                      : 'ascending'
                    : 'none'
                }
              >
                <button
                  disabled={column.key === 'attributes'}
                  onClick={() => onSort(column.key === 'percent' ? metric : column.key)}
                >
                  <span className="ellipsis">
                    {column.key === 'percent' && filesMode ? '范围占比' : column.title}
                  </span>
                  {query.sort === column.key && (
                    <ChevronDown
                      size={12}
                      style={{ transform: query.descending ? undefined : 'rotate(180deg)' }}
                    />
                  )}
                </button>
                <span
                  className="column-resizer"
                  role="separator"
                  aria-label={`调整${filesMode && column.key === 'percent' ? '范围占比' : column.title}列宽`}
                  aria-orientation="vertical"
                  title="拖动或按左右键调宽，双击或按 Home 恢复默认"
                  tabIndex={0}
                  onDoubleClick={() => resize(column.key)}
                  onKeyDown={(event) => {
                    if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) return;
                    event.preventDefault();
                    if (event.key === 'Home') {
                      resize(column.key);
                      return;
                    }
                    const current =
                      event.currentTarget.parentElement?.getBoundingClientRect().width;
                    if (current)
                      resize(column.key, current + (event.key === 'ArrowLeft' ? -12 : 12));
                  }}
                  onPointerDown={(event) => {
                    const current =
                      event.currentTarget.parentElement?.getBoundingClientRect().width;
                    if (!event.isPrimary || event.button !== 0 || !current) return;
                    drag.current = {
                      key: column.key,
                      pointer: event.pointerId,
                      x: event.clientX,
                      width: current,
                    };
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }}
                  onPointerMove={(event) => {
                    const value = drag.current;
                    if (
                      value?.pointer === event.pointerId &&
                      value.key === column.key &&
                      (event.clientX !== value.x || settings.widths[column.key] !== undefined)
                    )
                      resize(value.key, value.width + event.clientX - value.x);
                  }}
                  onPointerUp={() => {
                    drag.current = null;
                  }}
                  onPointerCancel={() => {
                    drag.current = null;
                  }}
                  onLostPointerCapture={() => {
                    drag.current = null;
                  }}
                />
              </div>
            ))}
          </div>
          <div style={{ height: result.rows.length * rowHeight, position: 'relative' }}>
            <div style={{ position: 'absolute', top: start * rowHeight, left: 0, right: 0 }}>
              {result.rows.slice(start, end).map((row, index) => (
                <div
                  key={row.entry.file.path}
                  data-position={start + index}
                  role="row"
                  aria-level={row.depth + 1}
                  aria-rowindex={offset + start + index + 2}
                  aria-selected={selected.has(row.entry.file.path)}
                  aria-expanded={
                    row.entry.file.directory && !filesMode
                      ? expanded.has(row.entry.file.path)
                      : undefined
                  }
                  className={`tree-grid-row ${selected.has(row.entry.file.path) ? 'selected' : ''} ${row.entry.file.attributes & 4 ? 'system-entry' : ''}`}
                  style={{ gridTemplateColumns: grid }}
                  tabIndex={selected.has(row.entry.file.path) || start + index === 0 ? 0 : -1}
                  onClick={() => onSelect(row.entry)}
                  onDoubleClick={() => {
                    if (row.entry.file.directory && !expanded.has(row.entry.file.path))
                      toggle(row.entry.file.path);
                    onOpen(row.entry);
                  }}
                  onKeyDown={(event) => keyboard(event, start + index)}
                >
                  <span role="gridcell">
                    <input
                      type="checkbox"
                      aria-label={`选择 ${filesMode ? row.entry.file.path : row.entry.file.name}`}
                      checked={selected.has(row.entry.file.path)}
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) =>
                        setSelected((value) => {
                          const next = new Set(value);
                          if (event.target.checked) next.add(row.entry.file.path);
                          else next.delete(row.entry.file.path);
                          return next;
                        })
                      }
                    />
                  </span>
                  {visible.map((column) => (
                    <div role="gridcell" key={column.key}>
                      {cell(row, column.key)}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
        {!loading && result.count === 0 && <Empty>没有匹配的项目</Empty>}
      </div>
      <Pager
        count={result.count}
        offset={offset}
        onChange={(value) => {
          setOffset(value);
          if (container.current) container.current.scrollTop = 0;
        }}
      />
      {chooser && (
        <Modal title="表格列" onClose={() => setChooser(false)}>
          <div className="field-stack">
            {columns
              .filter((column) => !filesMode || !['folders', 'count'].includes(column.key))
              .map((column) => (
                <label className="check-label" key={column.key}>
                  <input
                    type="checkbox"
                    disabled={column.key === 'name'}
                    checked={column.key === 'name' || settings.visible.includes(column.key)}
                    onChange={(event) =>
                      setSettings((value) => ({
                        ...value,
                        visible: event.target.checked
                          ? [...value.visible, column.key]
                          : value.visible.filter((key) => key !== column.key),
                      }))
                    }
                  />
                  {filesMode && column.key === 'percent' ? '范围占比' : column.title}
                </label>
              ))}
            <button
              onClick={() =>
                setSettings({
                  visible: columns
                    .filter((column) => !['modified', 'attributes'].includes(column.key))
                    .map((column) => column.key),
                  widths: {},
                })
              }
            >
              恢复默认列
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
