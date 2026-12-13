import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  File,
  Folder,
  FolderOpen,
  HardDrive,
  LayoutList,
  ListFilter,
  Maximize2,
  Minimize2,
  MoveRight,
  Pencil,
  Play,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  X,
  Download,
  Grid2X2,
} from 'lucide-react';
import { resultScope } from '../shared/presentation';
import { readDimension, readViewPreference, saveViewPreference } from '../shared/viewPreferences';
import { bridge, bytes, call, date, filename } from '../shared/api';
import { Modal, Select, Splitter } from '../shared/components';
import { ActionMenu } from '../shared/Overlays';
import { CapacityBar } from '../shared/CapacityBar';
import { TypeSummary } from '../shared/TypeSummary';
import { TreeTable } from '../shared/TreeTable';
import { TypesDialog } from '../shared/TypesDialog';
import { Treemap, type TreemapHandle } from '../shared/Treemap';
import type { Entry, Overview, Query, MapNode, Summary } from '../shared/types';

type Run = (operation: () => Promise<unknown>) => void;

export function Analysis({
  driveRoot,
  setDriveRoot,
  scanDrive,
  overview,
  version,
  run,
  theme,
  busy,
  refresh,
}: {
  driveRoot: string;
  setDriveRoot: (root: string) => void;
  scanDrive: (root: string, authorize?: boolean) => void;
  overview: Overview;
  version: number;
  run: Run;
  theme: string;
  busy: boolean;
  refresh: () => void;
}) {
  const selectedDrive = overview.drives.find(
    (drive) => drive.root.toLowerCase() === driveRoot.toLowerCase(),
  );
  const driveOptions = overview.drives.map((drive) => ({
    value: drive.root,
    label: `${drive.root.slice(0, 2)} ${drive.ready ? drive.label || '本地磁盘' : '未就绪'}`,
    disabled: !drive.ready,
  }));
  if (driveRoot && !selectedDrive)
    driveOptions.push({
      value: driveRoot,
      label: `${driveRoot.slice(0, 2)} 已断开`,
      disabled: true,
    });
  const [folder, setFolder] = useState<string | null>(null);
  const [layout, setLayout] = useState<'table' | 'map'>(() =>
    readViewPreference('disk-layout') === 'map' ? 'map' : 'table',
  );
  const [metric, setMetric] = useState<'allocated' | 'size'>('allocated');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filters, setFilters] = useState(false);
  const [exportDialog, setExportDialog] = useState(false);
  const [typesDialog, setTypesDialog] = useState(false);
  const [extension, setExtension] = useState('');
  const [minSize, setMinSize] = useState('');
  const [before, setBefore] = useState('');
  const [mode, setMode] = useState('contains');
  const [allFiles, setAllFiles] = useState(false);
  const [sort, setSort] = useState('allocated');
  const [descending, setDescending] = useState(true);
  const [mapResult, setMapResult] = useState<{ key: string; value: MapNode[] } | null>(null);
  const summaryKey = `${overview.current?.id ?? ''}|${folder ?? ''}|${metric}`;
  const [summaryResult, setSummaryResult] = useState<{ key: string; value: Summary } | null>(null);
  const summary = summaryResult?.key === summaryKey ? summaryResult.value : null;
  const mapNodes = mapResult?.key === summaryKey ? mapResult.value : [];
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectionTotals, setSelectionTotals] = useState({
    count: 0,
    size: 0,
    allocated: 0,
    files: 0,
  });
  const [detail, setDetail] = useState<Entry | null>(null);
  const [rename, setRename] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [tableWidth, setTableWidth] = useState(() => readDimension('disk-table-width', 0));
  const workspace = useRef<HTMLDivElement>(null);
  const [workspaceWidth, setWorkspaceWidth] = useState(1100);
  useEffect(() => {
    const observer = new ResizeObserver((entries) =>
      setWorkspaceWidth(entries[0].contentRect.width),
    );
    if (workspace.current) observer.observe(workspace.current);
    return () => observer.disconnect();
  }, [overview.current?.id]);
  useEffect(() => {
    saveViewPreference('disk-table-width', String(tableWidth));
  }, [tableWidth]);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [mapVisible, setMapVisible] = useState(true);
  const [tableHeight, setTableHeight] = useState(() => readDimension('disk-table-height', 360));
  const map = useRef<TreemapHandle>(null);
  const selectedKey = [...selected].sort().join('|');
  useEffect(() => {
    if (!selected.size || !overview.current) {
      setSelectionTotals({ count: 0, size: 0, allocated: 0, files: 0 });
      setDetail(null);
      return;
    }
    let active = true;
    run(async () => {
      const value = await call<typeof selectionTotals>('selection', { paths: [...selected] });
      if (active) setSelectionTotals(value);
    });
    return () => {
      active = false;
    };
  }, [selectedKey, overview.current?.id, run]);
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 220);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    saveViewPreference('disk-layout', layout);
  }, [layout]);
  useEffect(() => {
    saveViewPreference('disk-table-height', String(tableHeight));
  }, [tableHeight]);
  const scopeKey = overview.current?.roots.join('|') ?? '';
  const scanRoots = useMemo(() => overview.current?.roots ?? [], [scopeKey]);
  const folderRoot = scanRoots.find((root) => folder?.toLowerCase().startsWith(root.toLowerCase()));
  const folderLabel =
    folderRoot && folder && folderRoot.length > 3
      ? filename(folderRoot) + folder.slice(folderRoot.length)
      : folder;
  useEffect(() => {
    setFolder(null);
    setSelected(new Set());
  }, [scopeKey]);
  useEffect(() => {
    setSelected(new Set());
    setDetail(null);
    setDetailsOpen(false);
  }, [folder, search, debouncedSearch, extension, minSize, before, allFiles, mode]);
  useEffect(() => {
    setSelected(new Set());
    setDetail(null);
  }, [overview.current?.id]);
  const criteria = Boolean(search || debouncedSearch || extension || minSize || before);
  const filesMode = allFiles || criteria;
  const tableOnly = criteria || filters;
  const compactMap = !tableOnly && layout === 'map' && workspaceWidth < 960;
  const showMapOnly = !tableOnly && (mapExpanded || compactMap);
  const showMap = !tableOnly && (mapVisible || compactMap);
  function displayLayout(next: 'map' | 'table') {
    setLayout(next);
    setMapExpanded(false);
    if (next === 'map') {
      setMapVisible(true);
      setFilters(false);
    }
  }
  const query = useMemo<Query>(
    () => ({
      parent: filesMode ? null : (folder ?? ''),
      scope: filesMode ? folder : null,
      search: debouncedSearch,
      extension,
      minSize: Number(minSize || 0) * 1024 ** 2,
      before: before ? new Date(`${before}T23:59:59.999`).getTime() : null,
      sort: filesMode && ['count', 'folders'].includes(sort) ? 'allocated' : sort,
      descending,
      limit: 200,
      filesOnly: filesMode,
      mode,
      channel: 'analysis-table',
    }),
    [folder, filesMode, debouncedSearch, extension, minSize, before, sort, descending, mode],
  );
  useEffect(() => {
    if (!overview.current) return;
    let active = true;
    Promise.all([
      call<Summary>('summary', { scope: folder, metric }).then((value) => {
        if (active) setSummaryResult({ key: summaryKey, value });
      }),
      call<MapNode[]>('treemap', { scope: folder, metric }).then((nodes) => {
        if (active) setMapResult({ key: summaryKey, value: nodes });
      }),
    ]).catch((error) => {
      if (active) run(() => Promise.reject(error));
    });
    return () => {
      active = false;
    };
  }, [folder, version, metric, overview.current?.id]);
  function open(row: Entry) {
    if (row.file.directory && row.file.path) {
      setFolder(row.file.path);
      setAllFiles(false);
      setSearch('');
    }
  }
  function select(row: Entry) {
    if (row.file.path) {
      setDetail(row);
      setSelected(new Set([row.file.path]));
    }
  }
  function plan(action: string, destination?: string, name?: string) {
    return call('operations.plan', { action, paths: [...selected], destination, name });
  }
  const authorized = overview.scanAuthorization?.state === 'ready';
  const supportsFast = selectedDrive?.ready && selectedDrive.format?.toUpperCase() === 'NTFS';
  function changeMode(files: boolean) {
    if (files === filesMode && !criteria) return;
    if (tableOnly) displayLayout('table');
    setAllFiles(files);
    setSearch('');
    setFilters(false);
    setDebouncedSearch('');
    setExtension('');
    setMinSize('');
    setBefore('');
    if (!files) setFolder(null);
    setDetail(null);
    setSelected(new Set());
  }
  function sortColumn(column: string) {
    setSort(column);
    setDescending(query.sort === column ? !descending : true);
  }
  const totals = summary ?? (folder ? null : overview.current);
  const allocated = totals?.allocated ?? 0;
  const rootDrives = overview.drives.filter((d) =>
    scanRoots.some((root) => root.toLowerCase().startsWith(d.root.toLowerCase())),
  );
  const scope = resultScope(overview.current, driveRoot);
  const target = selectedDrive?.root.slice(0, 2);
  const showCapacity =
    scope.sameDisk &&
    scope.completeDisk &&
    rootDrives.some((drive) => drive.ready && drive.total > 0);
  const sourceLabel = !scope.sameDisk ? '上次' + scope.kind : scope.kind;
  const mapElement = (
    <Treemap
      ref={map}
      nodes={mapNodes}
      metric={metric}
      scope={folder}
      selected={selected.size === 1 ? [...selected][0] : undefined}
      onSelect={select}
      onOpen={open}
      theme={theme}
    />
  );
  const typeSummary = (
    <TypeSummary
      summary={summary}
      metric={metric}
      total={metric === 'allocated' ? allocated : (totals?.size ?? 0)}
      showAll={() => setTypesDialog(true)}
      select={(value) => {
        setExtension(value);
        setAllFiles(true);
        setFilters(true);
      }}
    />
  );
  const inspector = detail ? (
    <aside className="inspector">
      <div className="detail-name">
        {detail.file.directory ? <Folder size={24} /> : <File size={24} />}
        <strong>{detail.file.name}</strong>
      </div>
      <p className="path selectable">{detail.file.path}</p>
      <dl>
        <dt>实际占用</dt>
        <dd>{bytes(detail.file.directory ? detail.totalAllocated : detail.file.allocated)}</dd>
        <dt>文件大小</dt>
        <dd>{bytes(detail.totalSize)}</dd>
        <dt>修改时间</dt>
        <dd>{date(detail.file.modified)}</dd>
        <dt>文件数</dt>
        <dd>{detail.fileCount.toLocaleString()}</dd>
        {detail.file.links > 1 && (
          <>
            <dt>硬链接</dt>
            <dd>{detail.file.links}</dd>
          </>
        )}
      </dl>
      {detail.file.onlineOnly && <p className="notice">云端占位文件</p>}
      {detail.file.issue && <p className="notice">{detail.file.issue}</p>}
      {detail.file.directory && (
        <button
          onClick={() => {
            open(detail);
            setDetailsOpen(false);
          }}
        >
          进入目录
        </button>
      )}
    </aside>
  ) : null;
  return (
    <div className="analysis-page" data-empty={!overview.current}>
      <div className="toolbar">
        {!overview.current && <h1>空间分析</h1>}
        {overview.current && (
          <div className="drive-selector">
            <Select
              label={driveOptions.length ? '扫描目标' : '无可用磁盘'}
              value={selectedDrive?.root ?? driveRoot}
              onChange={setDriveRoot}
              options={driveOptions}
              disabled={busy}
              onOpenChange={(open) => {
                if (open) refresh();
              }}
              icon={<HardDrive size={18} />}
            />
          </div>
        )}
        <button
          className="primary"
          disabled={!selectedDrive?.ready || busy}
          onClick={() => scanDrive(selectedDrive!.root)}
        >
          <Play size={16} />
          {authorized && supportsFast ? '快速扫描' : '扫描'}
          {target ? ' ' + target : ''}
        </button>
        {supportsFast && !authorized && (
          <button
            className="fast-scan"
            title={'仅本次运行授权读取 ' + target + ' NTFS 文件索引'}
            disabled={busy || overview.scanAuthorization?.state === 'waiting'}
            onClick={() => scanDrive(selectedDrive.root, true)}
          >
            <Shield size={16} aria-hidden="true" />
            授权快扫
          </button>
        )}
        {overview.current && (
          <>
            <div className="search-field">
              <Search size={17} />
              <input
                aria-label="搜索名称或路径"
                placeholder="在结果中搜索名称或路径"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {search && (
                <button className="icon-button" aria-label="清空搜索" onClick={() => setSearch('')}>
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              className={filters || criteria ? 'active' : ''}
              aria-expanded={filters}
              onClick={() => setFilters((value) => !value)}
            >
              <ListFilter size={17} />
              筛选
            </button>
            <div className="segmented" aria-label="布局">
              <button
                className={tableOnly || (layout === 'table' && !showMapOnly) ? 'active' : ''}
                aria-label="目录与文件表布局"
                title="目录与文件表"
                onClick={() => displayLayout('table')}
              >
                <LayoutList size={18} />
              </button>
              <button
                className={!tableOnly && (layout === 'map' || showMapOnly) ? 'active' : ''}
                aria-label="矩形树图布局"
                title={criteria ? '清除筛选后可查看完整树图' : '矩形树图'}
                disabled={criteria}
                onClick={() => displayLayout('map')}
              >
                <Grid2X2 size={18} />
              </button>
            </div>
          </>
        )}
      </div>
      {overview.current && filters && (
        <div className="filter-bar">
          <label>
            类型
            <input
              placeholder=".zip"
              value={extension === '<none>' ? '无扩展名' : extension}
              onChange={(e) => setExtension(e.target.value)}
            />
          </label>
          <label>
            至少 MiB
            <input
              type="number"
              min="0"
              value={minSize}
              onChange={(e) => setMinSize(e.target.value)}
            />
          </label>
          <label>
            修改截至
            <input type="date" value={before} onChange={(e) => setBefore(e.target.value)} />
          </label>
          <Select
            label="搜索方式"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'contains', label: '包含文字' },
              { value: 'wildcard', label: '通配符' },
              { value: 'regex', label: '正则表达式' },
            ]}
          />

          <button
            onClick={() => {
              setExtension('');
              setMinSize('');
              setBefore('');
              setSearch('');
              setDebouncedSearch('');
              setAllFiles(false);
              setMode('contains');
              setFilters(false);
            }}
          >
            重置
          </button>
        </div>
      )}
      {!overview.current ? (
        <div className="analysis-empty">
          <h2>{overview.drives.length ? '选择磁盘' : '未发现可用磁盘'}</h2>
          <div className="drive-list">
            {overview.drives.map((drive) => (
              <button
                type="button"
                key={drive.root}
                disabled={!drive.ready || busy}
                className="drive"
                data-full={drive.total > 0 && drive.free / drive.total < 0.1}
                aria-label={`选择 ${drive.root.slice(0, 2)}`}
                aria-pressed={drive.root === selectedDrive?.root}
                onClick={() => setDriveRoot(drive.root)}
              >
                <span>
                  <HardDrive size={20} />
                  <span
                    className="ellipsis"
                    title={`${drive.root.slice(0, 2)} ${drive.label || '本地磁盘'}`}
                  >
                    {drive.root.slice(0, 2)} {drive.label || '本地磁盘'}
                  </span>
                  {drive.root === selectedDrive?.root && (
                    <Check aria-hidden="true" size={17} className="push-right" />
                  )}
                </span>
                {drive.ready && drive.total > 0 && (
                  <strong>
                    {bytes(drive.total - drive.free)}{' '}
                    <small>
                      已用 · {(((drive.total - drive.free) / drive.total) * 100).toFixed(1)}%
                    </small>
                  </strong>
                )}
                <div className="capacity">
                  <i
                    style={{
                      width: `${drive.total ? ((drive.total - drive.free) / drive.total) * 100 : 0}%`,
                    }}
                  />
                </div>
                <small>
                  {drive.ready
                    ? `可用 ${bytes(drive.free)} / ${bytes(drive.total)} · ${drive.format}`
                    : '未就绪'}
                </small>
              </button>
            ))}
          </div>
          <button type="button" className="cn-plain" onClick={refresh}>
            <RefreshCw aria-hidden="true" />
            刷新磁盘
          </button>
        </div>
      ) : (
        <>
          {!criteria && (
            <div className="analysis-summary">
              <div className="summary-metric">
                <Select
                  label="统计口径"
                  value={metric}
                  onChange={(value) => {
                    setMetric(value as 'allocated' | 'size');
                    setSort(value);
                  }}
                  options={[
                    { value: 'allocated', label: '实际占用' },
                    { value: 'size', label: '文件大小' },
                  ]}
                />
                <strong>
                  {totals ? bytes(metric === 'allocated' ? allocated : totals.size) : '—'}
                </strong>
              </div>
              <div className="summary-metric">
                <span>文件</span>
                <strong>{totals?.count.toLocaleString() ?? '—'}</strong>
              </div>
              <div className="summary-metric">
                <span>文件夹</span>
                <strong>{totals?.folderCount?.toLocaleString() ?? '—'}</strong>
              </div>
              {showCapacity ? (
                <CapacityBar
                  total={rootDrives.reduce((sum, drive) => sum + drive.total, 0)}
                  free={rootDrives.reduce((sum, drive) => sum + drive.free, 0)}
                  scanned={overview.current.allocated}
                />
              ) : (
                <div className="result-origin" data-mismatch={!scope.sameDisk}>
                  <span>{sourceLabel}</span>
                  <strong title={scanRoots.join('、')}>{scope.path}</strong>
                </div>
              )}
            </div>
          )}
          <div className="breadcrumb-row" data-mismatch={!scope.sameDisk}>
            {criteria && <span className="source-kind">{sourceLabel}</span>}
            <button
              className="icon-button"
              disabled={!folder}
              aria-label="返回上级"
              onClick={() =>
                setFolder(
                  scanRoots.includes(folder!)
                    ? null
                    : folder!.slice(0, Math.max(3, folder!.lastIndexOf('\\'))) || null,
                )
              }
            >
              <ArrowUp size={17} />
            </button>
            <button
              className="text-button"
              title={scanRoots.join('、')}
              onClick={() => setFolder(null)}
            >
              {criteria || !scope.sameDisk
                ? scope.path
                : scanRoots.length === 1
                  ? filename(scanRoots[0])
                  : '扫描范围'}
            </button>
            {folder && (
              <>
                <ChevronRight size={14} />
                <span className="path" title={folder}>
                  {folderLabel}
                </span>
              </>
            )}
            {criteria && (
              <button className="scope-reset" title="显示全部文件" onClick={() => changeMode(true)}>
                含子目录 · 清除筛选
                <X size={14} />
              </button>
            )}
            <button
              className="icon-button push-right"
              title={'刷新当前目录 ' + (folder ?? scanRoots.join('、'))}
              aria-label="刷新当前目录"
              disabled={busy || overview.current.imported}
              onClick={() =>
                run(() =>
                  folder
                    ? call('scan.refresh', { paths: [folder] })
                    : call('scan.start', { roots: scanRoots, fast: authorized }),
                )
              }
            >
              <RefreshCw size={16} />
            </button>
            <button title="导出扫描结果" onClick={() => setExportDialog(true)}>
              <Download size={16} />
              导出
            </button>
          </div>
          <div
            ref={workspace}
            className={
              'analysis-workspace layout-' +
              (tableOnly ? 'table' : layout) +
              (showMapOnly ? ' map-expanded' : '') +
              (!showMap ? ' map-collapsed' : '') +
              (tableOnly ? ' results-only' : '')
            }
            style={
              {
                '--table-height': tableHeight + 'px',
                '--table-width':
                  Math.min(
                    tableWidth || workspaceWidth * 0.52,
                    Math.max(260, workspaceWidth - 280),
                  ) + 'px',
              } as React.CSSProperties
            }
          >
            {!showMapOnly && (
              <section className="analysis-table-area">
                <TreeTable
                  roots={scanRoots}
                  indexId={overview.current.id}
                  revision={version}
                  query={query}
                  filesMode={filesMode}
                  changeMode={changeMode}
                  metric={metric}
                  totals={{ size: totals?.size ?? 0, allocated }}
                  selected={selected}
                  setSelected={setSelected}
                  onSelect={select}
                  onOpen={open}
                  onSort={sortColumn}
                  run={run}
                  actions={
                    <div className="selection-actions">
                      {selected.size > 0 && (
                        <>
                          <span className="selection-count">已选 {selected.size} 项</span>
                          <button
                            disabled={selected.size !== 1}
                            title="定位文件"
                            aria-label="定位文件"
                            onClick={() => run(() => bridge().reveal([...selected][0]))}
                          >
                            <FolderOpen size={16} />
                            <span>定位</span>
                          </button>
                          <button
                            disabled={selected.size !== 1}
                            title="复制路径"
                            aria-label="复制路径"
                            onClick={() => run(() => bridge().copy([...selected][0]))}
                          >
                            <Copy size={16} />
                            <span>复制路径</span>
                          </button>
                          <button
                            disabled={busy || overview.current.imported}
                            title="移入回收站"
                            aria-label="移入回收站"
                            onClick={() => run(() => plan('recycle'))}
                          >
                            <Trash2 size={16} />
                            <span>回收站</span>
                          </button>
                          <ActionMenu
                            items={[
                              {
                                label: '详细信息',
                                disabled: selected.size !== 1,
                                icon: <File size={16} />,
                                onSelect: () =>
                                  run(async () => {
                                    const entry = await call<Entry>('entry', {
                                      path: [...selected][0],
                                    });
                                    if (entry) {
                                      setDetail(entry);
                                      setDetailsOpen(true);
                                    }
                                  }),
                              },
                              {
                                label: '移动',
                                icon: <MoveRight size={16} />,
                                disabled: busy || overview.current.imported,
                                onSelect: () =>
                                  run(async () => {
                                    const paths = await bridge().folders();
                                    if (paths[0]) return plan('move', paths[0]);
                                  }),
                              },
                              {
                                label: '重命名',
                                icon: <Pencil size={16} />,
                                disabled: selected.size !== 1 || busy || overview.current.imported,
                                onSelect: () => {
                                  setRename([...selected][0]);
                                  setNewName(filename([...selected][0]));
                                },
                              },
                              {
                                label: '永久删除',
                                icon: <Trash2 size={16} />,
                                danger: true,
                                disabled: busy || overview.current.imported,
                                onSelect: () => run(() => plan('delete')),
                              },
                            ]}
                          />
                        </>
                      )}
                      <button className="compact-types" onClick={() => setTypesDialog(true)}>
                        类型统计
                      </button>
                    </div>
                  }
                />
                {!tableOnly && layout === 'table' && typeSummary}
              </section>
            )}
            {!showMapOnly && !tableOnly && (layout === 'map' || showMap) && (
              <Splitter
                direction={layout === 'map' ? 'vertical' : 'horizontal'}
                value={
                  layout === 'map'
                    ? Math.min(
                        tableWidth || workspaceWidth * 0.52,
                        Math.max(260, workspaceWidth - 280),
                      )
                    : tableHeight
                }
                minimum={layout === 'map' ? 260 : 160}
                maximum={layout === 'map' ? Math.max(260, workspaceWidth - 280) : 600}
                onChange={layout === 'map' ? setTableWidth : setTableHeight}
                label={layout === 'map' ? '文件表宽度' : '文件表高度'}
              />
            )}
            {!tableOnly && (
              <section className="analysis-map-area">
                <div className="map-heading">
                  <button
                    className="text-button"
                    onClick={() => {
                      if (showMapOnly) displayLayout('table');
                      else setMapVisible((value) => !value);
                    }}
                  >
                    {showMap ? <ChevronDown size={15} /> : <ChevronRight size={15} />}空间分布
                  </button>
                  <button
                    className="icon-button push-right"
                    aria-label="放大或还原树图"
                    title="放大或还原树图"
                    onClick={() => {
                      if (compactMap) displayLayout('table');
                      else setMapExpanded((value) => !value);
                      setMapVisible(true);
                    }}
                  >
                    {showMapOnly ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                  </button>
                </div>
                {showMap && <div className="map-bottom">{mapElement}</div>}
                {layout === 'map' && !showMapOnly && typeSummary}
              </section>
            )}
          </div>
          <div className="scan-status">
            {selected.size > 0 && (
              <span className="selected-totals">
                {selectionTotals.files.toLocaleString()} 个文件 · 大小 {bytes(selectionTotals.size)}{' '}
                · 占用 {bytes(selectionTotals.allocated)}
              </span>
            )}
            <span
              title={`${overview.current.method}${overview.current.timing?.saveMs != null ? ` · 历史保存 ${(overview.current.timing.saveMs / 1000).toFixed(2)} 秒` : ''}`}
            >
              {date(overview.current.created)}
              {overview.current.imported
                ? ' · 导入快照'
                : overview.current.status === 'updated'
                  ? ' · 已局部刷新'
                  : overview.current.status !== 'complete'
                    ? ' · 部分扫描'
                    : ''}
              {' · '}分析 {(overview.current.durationMs / 1000).toFixed(2)} 秒
            </span>
            {!!summary?.issues.length && (
              <details>
                <summary>读取问题 ({summary.issues.length})</summary>
                <div className="issue-popover">
                  {summary.issues.map((issue, index) => (
                    <p key={index}>{issue}</p>
                  ))}
                </div>
              </details>
            )}
          </div>
        </>
      )}
      {detailsOpen && inspector && (
        <Modal title="详细信息" onClose={() => setDetailsOpen(false)}>
          {inspector}
        </Modal>
      )}
      {typesDialog && (
        <TypesDialog
          scope={folder}
          close={() => setTypesDialog(false)}
          select={(value) => {
            setExtension(value);
            setAllFiles(true);
            setFilters(true);
          }}
          run={run}
        />
      )}
      {exportDialog && (
        <Modal title="导出扫描结果" onClose={() => setExportDialog(false)}>
          <div className="field-stack">
            <button
              onClick={() =>
                run(async () => {
                  await bridge().export('csv', query);
                  setExportDialog(false);
                })
              }
            >
              当前筛选结果 CSV
            </button>
            <button
              onClick={() =>
                run(async () => {
                  await bridge().export('csv', { filesOnly: true });
                  setExportDialog(false);
                })
              }
            >
              全部文件 CSV
            </button>
            <button
              onClick={() =>
                run(async () => {
                  await bridge().export('snapshot', {});
                  setExportDialog(false);
                })
              }
            >
              当前扫描快照
            </button>
            <button
              disabled={!showMap}
              onClick={() =>
                run(async () => {
                  const image = map.current?.png();
                  if (image) await bridge().png(image);
                  setExportDialog(false);
                })
              }
            >
              树图 PNG
            </button>
          </div>
        </Modal>
      )}
      {rename && (
        <Modal title="重命名" onClose={() => setRename(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(() => plan('rename', undefined, newName));
              setRename(null);
            }}
          >
            <p className="path">{rename}</p>
            <label className="field">
              <input
                aria-label="新名称"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
              />
            </label>
            <div className="modal-actions">
              <button type="button" onClick={() => setRename(null)}>
                取消
              </button>
              <button className="primary" type="submit">
                预览
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
