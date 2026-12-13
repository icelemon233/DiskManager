import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Activity, CircleAlert, HardDrive, Settings as SettingsIcon, X } from 'lucide-react';
import { actionLabels, bridge, bytes, call, filename, message } from './shared/api';
import { onViewPreferenceFailure } from './shared/viewPreferences';
import { Modal, VirtualList } from './shared/components';
import { TaskCenter } from './features/tasks/TaskCenter';
import { useTaskCenter } from './features/tasks/useTaskCenter';
import { Tasks } from './features/tasks/TasksPage';
import { WindowControls } from './shared/WindowControls';
import type { Job, OperationPlan, Overview, Plan, WindowPreferences } from './shared/types';
import { Analysis } from './features/Analysis';
import { History } from './features/History';
import { DuplicateFiles } from './features/Duplicates';
import { Cleanup } from './features/Cleanup';
import { Settings } from './features/Settings';
import { OperationHistory } from './features/Activity';

import { StorageHome } from './features/StorageHome';
import { BackHome } from './cinna/Hub';
import { resultScope } from './shared/presentation';

const pageNames: Record<string, string> = {
  home: '首页',
  analysis: '空间分析',
  duplicates: '重复文件',
  cleanup: '清理',
  tasks: '后台任务',
  history: '历史对比',
  operations: '操作记录',
  settings: '设置',
};

const pathGraphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function PlanPath({ value, destination = false }: { value: string; destination?: boolean }) {
  const name = filename(value);
  const nameIndex = value.lastIndexOf(name);
  const splitIndex = nameIndex > 0 && value[nameIndex - 1] === '\\' ? nameIndex - 1 : nameIndex;
  const prefix = value.slice(0, splitIndex);
  const suffix = Array.from(
    pathGraphemes.segment(value.slice(splitIndex)),
    ({ segment }) => segment,
  );
  const leading = suffix.slice(0, -12).join('');
  const trailing = suffix.slice(-12).join('');
  const Tag = destination ? 'small' : 'span';
  return (
    <Tag className="path plan-path" title={value}>
      {destination && <span className="plan-path-arrow">→</span>}
      <span className="plan-path-text">
        {prefix && <span className="plan-path-prefix">{prefix}</span>}
        <span className="plan-path-name">
          {leading && <span className="plan-path-leading">{leading}</span>}
          <span className="plan-path-trailing">{trailing}</span>
        </span>
      </span>
    </Tag>
  );
}

function PlanDialog({
  value,
  close,
  run,
}: {
  value: Plan;
  close: () => void;
  run: (operation: () => Promise<unknown>) => void;
}) {
  const [confirmation, setConfirmation] = useState('');
  const permanent = value.kind === 'files' && value.plan.action === 'delete';
  const advanced = value.kind === 'tool' && value.plan.target.kind === 'shared';
  const phrase = permanent ? '永久删除' : '清空依赖';
  const executable = value.kind === 'tool' || value.plan.items.some((item) => !item.error);
  const label = value.kind === 'tool' ? '清理缓存' : actionLabels[value.plan.action];
  return (
    <Modal title={label} onClose={close} wide>
      {value.kind === 'files' ? (
        <>
          <div className="plan-summary">
            <strong>{value.plan.items.length} 个项目</strong>
            <span>
              选中占用 {bytes(value.plan.items.reduce((sum, item) => sum + item.allocated, 0))}
            </span>
          </div>
          <VirtualList
            items={value.plan.items}
            rowHeight={64}
            className="plan-list"
            style={{ height: Math.min(280, Math.max(1, value.plan.items.length) * 64 + 2) }}
            label="待执行清单"
            render={(item) => (
              <div className="plan-row">
                <div className="record-name">
                  <PlanPath value={item.path} />
                  {item.destination && <PlanPath value={item.destination} destination />}
                  {item.error && (
                    <small className="error-text" title={item.error}>
                      {item.error}
                    </small>
                  )}
                </div>
                <span>{item.error ? '跳过' : bytes(item.allocated)}</span>
              </div>
            )}
          />
          {value.plan.warnings.map((warning) => (
            <p className="notice" key={warning}>
              {warning}
            </p>
          ))}
        </>
      ) : (
        <div className="field-stack">
          <strong>{value.plan.target.name}</strong>
          <p className="path selectable">{value.plan.target.root}</p>
          <p className="notice">缓存将永久删除。{value.plan.target.impact}</p>
        </div>
      )}
      {(permanent || advanced) && (
        <label className="field confirmation">
          输入“{phrase}”确认
          <input
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            autoComplete="off"
          />
        </label>
      )}
      <div className="modal-actions">
        <button onClick={close}>取消</button>
        <button
          className={permanent || advanced ? 'danger' : 'primary'}
          disabled={!executable || ((permanent || advanced) && confirmation !== phrase)}
          onClick={() =>
            run(async () => {
              const result = await bridge().execute(value.plan.id, value.kind);
              if (result) close();
            })
          }
        >
          {label}
        </button>
      </div>
    </Modal>
  );
}

export default function App() {
  const [page, setPage] = useState('home');
  const [driveRoot, setDriveRoot] = useState('');
  const previousPage = useRef(page);
  const source = useRef<string | null>(null);
  const main = useRef<HTMLElement>(null);
  const [requesting, setRequesting] = useState(false);
  const scanLock = useRef(false);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [appearance, setAppearance] = useState<WindowPreferences>(
    () =>
      window.diskManager?.startup ?? {
        theme: 'system',
        nativeTheme: 'light',
        closeBehavior: 'tray',
      },
  );
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobsReady, setJobsReady] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const jobGeneration = useRef(0);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ message: string; duration: number } | null>(null);
  const [caption, setCaption] = useState({ hovered: 0, pressed: 0 });
  const [maximized, setMaximized] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [cleanupPreview, setCleanupPreview] = useState<{ id: string; value: Plan } | null>(null);
  const seenJobs = useRef(new Set<string>());
  const overviewGeneration = useRef(0);
  const run = useCallback((operation: () => Promise<unknown>) => {
    void operation().catch((reason) => setError(message(reason)));
  }, []);
  const refresh = useCallback(() => {
    const generation = ++overviewGeneration.current;
    run(async () => {
      try {
        const value = await call<Overview>('overview');
        if (generation === overviewGeneration.current) {
          setOverview(value);
          setVersion((value) => value + 1);
        }
      } catch (error) {
        if (generation === overviewGeneration.current) throw error;
      }
    });
  }, [run]);
  const applyJobs = useCallback(
    (value: Job[]) => {
      if (!Array.isArray(value)) return;
      jobGeneration.current++;
      setJobs(value);
      setJobsReady(true);
      for (const job of value) {
        if (
          !['complete', 'failed', 'cancelled'].includes(job.state) ||
          seenJobs.current.has(job.id)
        )
          continue;
        seenJobs.current.add(job.id);
        if (job.kind === 'authorization' || (job.kind === 'scan' && job.state === 'cancelled')) {
          refresh();
          continue;
        }
        if (job.state === 'failed') {
          refresh();
          continue;
        }
        if (job.kind === 'plan' && job.state === 'complete')
          run(async () => {
            const completed = await call<Job>('jobs.result', { id: job.id });
            setPlan({ kind: 'files', plan: completed.result as OperationPlan });
          });
        else if (['cache-preview', 'rule-preview'].includes(job.kind) && job.state === 'complete')
          run(async () => {
            const completed = await call<Job>('jobs.result', { id: job.id });
            setCleanupPreview({
              id: job.id,
              value:
                job.kind === 'rule-preview'
                  ? { kind: 'files', plan: completed.result as OperationPlan }
                  : (completed.result as Plan),
            });
          });
        else if (job.state === 'complete') {
          if (['operations', 'cache'].includes(job.kind)) setCleanupPreview(null);
          refresh();
        }
      }
    },
    [refresh, run],
  );
  useEffect(() => {
    refresh();
    run(async () => {
      const generation = jobGeneration.current;
      const initial = await call<Job[]>('jobs.list');
      if (generation !== jobGeneration.current) return;
      initial
        .filter((job) => ['complete', 'failed', 'cancelled'].includes(job.state))
        .forEach((job) => seenJobs.current.add(job.id));
      setJobs(initial);
      setJobsReady(true);
    });
    if (!window.diskManager) return;
    return bridge().subscribe((event) => {
      if (event.name === 'jobs') applyJobs(event.data as Job[]);
      if (event.name === 'preferences') setAppearance(event.data as WindowPreferences);
      if (event.name === 'caption') setCaption(event.data as typeof caption);
      if (event.name === 'window-state')
        setMaximized((event.data as { maximized: boolean }).maximized);
      if (event.name === 'error') setError(String(event.data));
      if (event.name === 'notice')
        setNotice(event.data == null ? null : { message: String(event.data), duration: 2000 });
      if (event.name === 'navigate') setPage(String(event.data));
    });
  }, [refresh, applyJobs, run]);
  const theme = appearance.theme === 'system' ? appearance.nativeTheme : appearance.theme;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(
    () =>
      onViewPreferenceFailure(() =>
        setNotice({ message: '布局偏好暂时无法保存，本次仍可使用。', duration: 4000 }),
      ),
    [],
  );
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.duration);
    return () => clearTimeout(timer);
  }, [notice]);
  const activeJobs = jobs.filter((job) => ['running', 'queued'].includes(job.state));
  const taskCenter = useTaskCenter(jobs, jobsReady);
  const acknowledgementRequests = useRef(new Set<string>());
  const acknowledgeTask = useCallback(
    (job: Job) => {
      if (acknowledgementRequests.current.has(job.id)) return;
      acknowledgementRequests.current.add(job.id);
      run(async () => {
        try {
          await call('jobs.acknowledge', { id: job.id });
        } catch (error) {
          acknowledgementRequests.current.delete(job.id);
          throw error;
        }
      });
    },
    [run],
  );
  const cancelTask = useCallback(
    (job: Job) => run(() => call('jobs.cancel', { id: job.id })),
    [run],
  );
  const exportCurrent = () => run(() => bridge().export('snapshot', {}));
  const busy = requesting || activeJobs.some((job) => job.kind !== 'snapshot-save');
  const currentRoot = overview?.current?.roots[0]?.match(/^[A-Za-z]:\\/)?.[0];
  const selectedRoot =
    driveRoot || currentRoot || overview?.drives.find((d) => d.ready)?.root || '';
  const currentId = overview?.current?.id;
  const scope = resultScope(overview?.current ?? null, selectedRoot);
  const scopedOverview =
    overview && !scope.sameDisk && overview.current ? { ...overview, current: null } : overview;
  useLayoutEffect(() => {
    if (page === previousPage.current || !main.current || !overview) return;
    previousPage.current = page;
    const region = main.current;
    region.scrollTop = 0;
    const body = region.querySelector<HTMLElement>('.page-slot:not([hidden]) > .page-body');
    if (body) body.scrollTop = 0;
    const target =
      page === 'home' && source.current
        ? document.querySelector<HTMLElement>(
            '[data-testid="' + CSS.escape(source.current) + '"]:not(:disabled)',
          )
        : null;
    (target ?? region).focus({ preventScroll: true });
    if (page === 'home') source.current = null;
  }, [page, overview]);
  useEffect(() => {
    if (currentRoot) setDriveRoot(currentRoot);
  }, [currentId, currentRoot]);
  const scanDrive = (root: string, authorize = false) => {
    const drive = overview?.drives.find((d) => d.root === root && d.ready);
    if (!drive || busy || scanLock.current) return;
    const fast =
      drive.format.toUpperCase() === 'NTFS' &&
      (authorize || overview?.scanAuthorization?.state === 'ready');
    setDriveRoot(root);
    scanLock.current = true;
    setRequesting(true);
    run(async () => {
      try {
        await call('scan.start', { roots: [root], fast, authorize: fast && authorize });
        setPage((p) => (p === 'home' ? 'analysis' : p));
      } finally {
        scanLock.current = false;
        setRequesting(false);
      }
    });
  };
  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => {
      if (
        e.key !== 'Escape' ||
        e.defaultPrevented ||
        e.isComposing ||
        page === 'home' ||
        taskOpen ||
        plan ||
        document.querySelector(
          'dialog[open], [role=dialog]:not([popover]), [popover]:popover-open, [role=listbox], [data-state=open]',
        )
      )
        return;
      if (e.target instanceof Element && e.target.closest('input,textarea,[contenteditable]'))
        return;
      setPage('home');
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [page, plan, taskOpen]);
  useEffect(() => setTaskOpen(false), [page]);
  return (
    <div
      className="app-shell cn-suite"
      data-theme={theme}
      onClickCapture={(event) => {
        if (page !== 'home' || !(event.target instanceof Element)) return;
        const button = event.target.closest('button');
        if (button)
          source.current = button.closest('.disk-corner')
            ? 'nav-tasks'
            : (button.dataset.testid ?? null);
      }}
    >
      <header className="titlebar">
        {page !== 'home' && <BackHome onClick={() => setPage('home')} />}
        <img
          src={theme === 'dark' ? './title-dark.png' : './title.png'}
          srcSet={
            theme === 'dark'
              ? './title-dark.png 1x, ./icon-dark.png 2x'
              : './title.png 1x, ./icon.png 2x'
          }
          alt=""
        />
        <span>DiskManager</span>
        {window.diskManager?.startup.qa && <small>测试</small>}
        <div className="disk-tools">
          <aside className="disk-corner" aria-label="任务进度">
            {' '}
            <TaskCenter
              flows={taskCenter.sorted}
              suggested={taskCenter.suggested}
              activeCount={taskCenter.activeCount}
              expandedSidebar
              open={taskOpen}
              onOpenChange={setTaskOpen}
              acknowledge={acknowledgeTask}
              cancel={cancelTask}
              showAll={() => setPage('tasks')}
              currentId={overview?.current?.id}
              exportCurrent={exportCurrent}
            />
          </aside>
          {page !== 'tasks' && (
            <button
              className="cn-plain"
              data-testid="nav-tasks"
              type="button"
              onClick={() => setPage('tasks')}
            >
              <Activity aria-hidden="true" />
              后台任务
            </button>
          )}
          {page !== 'settings' && (
            <button
              className="cn-plain"
              data-testid="nav-settings"
              type="button"
              onClick={() => setPage('settings')}
            >
              <SettingsIcon aria-hidden="true" />
              设置
            </button>
          )}
        </div>
        <WindowControls
          maximized={maximized}
          hovered={caption.hovered}
          pressed={caption.pressed}
          onAction={(action) => bridge().window(action)}
        />
      </header>
      <main
        ref={main}
        className="main-content"
        tabIndex={-1}
        aria-label={pageNames[page]}
        data-page={page}
      >
        {error && (
          <div className="error-banner" role="alert">
            <CircleAlert size={18} />
            <span>{error}</span>
            <button className="icon-button" aria-label="关闭错误提示" onClick={() => setError('')}>
              <X size={16} />
            </button>
          </div>
        )}
        {overview?.notice && <div className="notice-banner">{overview.notice}</div>}
        {overview && scopedOverview ? (
          <>
            {page === 'home' && (
              <StorageHome
                overview={scopedOverview}
                selected={selectedRoot}
                choose={setDriveRoot}
                navigate={setPage}
                scan={scanDrive}
                refresh={refresh}
                busy={busy}
                jobs={jobs}
              />
            )}
            <section className="page-slot" hidden={page !== 'analysis'}>
              <Analysis
                driveRoot={selectedRoot}
                setDriveRoot={setDriveRoot}
                scanDrive={scanDrive}
                overview={overview}
                version={version}
                run={run}
                theme={theme}
                busy={busy}
                refresh={refresh}
              />
            </section>
            <section className="page-slot" hidden={page !== 'history'}>
              <History
                version={version}
                run={run}
                openAnalysis={() => {
                  refresh();
                  setPage('analysis');
                }}
              />
            </section>
            <section className="page-slot" hidden={page !== 'duplicates'}>
              <DuplicateFiles
                key={scopedOverview.current?.id ?? 'empty'}
                openAnalysis={() => setPage('analysis')}
                overview={scopedOverview}
                version={version}
                run={run}
                busy={busy}
              />
            </section>
            <section className="page-slot" hidden={page !== 'cleanup'}>
              <Cleanup
                jobs={jobs}
                preview={cleanupPreview}
                confirm={setPlan}
                active={page === 'cleanup'}
                overview={overview}
                run={run}
                refresh={refresh}
                busy={busy}
              />
            </section>
            <section className="page-slot" hidden={page !== 'operations'}>
              <OperationHistory version={version} run={run} />
            </section>
            <section className="page-slot" hidden={page !== 'tasks'}>
              <Tasks
                flows={taskCenter.flows}
                active={page === 'tasks'}
                acknowledge={acknowledgeTask}
                cancel={cancelTask}
                currentId={overview.current?.id}
                exportCurrent={exportCurrent}
              />
            </section>
            <section className="page-slot" hidden={page !== 'settings'}>
              <Settings overview={overview} appearance={appearance} run={run} refresh={refresh} />
            </section>
          </>
        ) : (
          <div className="startup">
            <HardDrive size={40} strokeWidth={1.2} />
            <p>{error ? '本机服务连接失败' : '正在读取磁盘与本地记录…'}</p>
            {error && <button onClick={refresh}>重试连接</button>}
          </div>
        )}
      </main>
      {notice && (
        <div className="toast" role="status">
          {notice.message}
        </div>
      )}
      {plan && <PlanDialog key={plan.plan.id} value={plan} close={() => setPlan(null)} run={run} />}
    </div>
  );
}
