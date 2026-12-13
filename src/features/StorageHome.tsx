import { useState } from 'react';
import { Platter } from './Platter';
import {
  Activity,
  BrushCleaning,
  ChevronRight,
  Copy,
  HardDrive,
  History,
  ListChecks,
  Play,
  RotateCw,
  Search,
} from 'lucide-react';
import { Hub, HubLink } from '../cinna/Hub';
import { resultScope } from '../shared/presentation';
import { bytes, date } from '../shared/api';
import type { Job, Overview } from '../shared/types';

interface Props {
  overview: Overview;
  selected: string;
  choose: (root: string) => void;
  navigate: (page: string) => void;
  scan: (root: string) => void;
  refresh: () => void;
  busy: boolean;
  jobs: Job[];
}
export function StorageHome({
  overview,
  selected,
  choose,
  navigate,
  scan,
  refresh,
  busy,
  jobs,
}: Props) {
  const [showUsed, setShowUsed] = useState(false);
  const volume = overview.drives.find((d) => d.root.toLowerCase() === selected.toLowerCase());
  const ready = Boolean(volume?.ready);
  const known =
    volume?.ready && volume.total > 0 && volume.free >= 0 && volume.free <= volume.total;
  const [capacity, unit] = known
    ? bytes(showUsed ? volume.total - volume.free : volume.free).split(' ')
    : ['—', ''];
  const current = overview.current;
  const scope = resultScope(current, selected);
  const target = volume?.root.slice(0, 2);
  const scanning = jobs.find(
    (j) => ['queued', 'running'].includes(j.state) && ['scan', 'refresh'].includes(j.kind),
  );
  const authorized =
    overview.scanAuthorization?.state === 'ready' && volume?.format.toUpperCase() === 'NTFS';
  const last = current?.created ? new Date(current.created) : null;
  const readable = last && !Number.isNaN(last.getTime());
  const jobActive = (kinds: string[]) =>
    jobs.some((j) => ['running', 'queued'].includes(j.state) && kinds.includes(j.kind));
  const cta = scanning
    ? '查看进度'
    : !ready
      ? '开始扫描'
      : (authorized ? '快速扫描 ' : '扫描 ') + target;
  const cards = (
    <>
      <HubLink
        title="空间分析"
        icon={<HardDrive aria-hidden="true" />}
        testId="nav-analysis"
        value={current ? current.count.toLocaleString('zh-CN') : '选择磁盘'}
        unit={current ? (scope.completeDisk ? '个文件' : '个文件 · ' + scope.kind) : ''}
        onClick={() => navigate('analysis')}
      />
      <HubLink
        title="重复文件"
        icon={<Copy aria-hidden="true" />}
        testId="nav-duplicates"
        tone="violet"
        value={
          current && jobActive(['duplicates'])
            ? '查重中'
            : current && !current.imported
              ? '内容查重'
              : '查看范围'
        }
        onClick={() => navigate('duplicates')}
      />
      <HubLink
        title="清理"
        icon={<BrushCleaning aria-hidden="true" />}
        tone="mint"
        testId="nav-cleanup"
        value={jobActive(['cache-preview', 'rule-preview']) ? '正在分析' : '缓存与规则'}
        onClick={() => navigate('cleanup')}
      />
    </>
  );
  return (
    <Hub
      label="磁盘概览"
      actions={cards}
      art={
        <Platter
          key={scanning?.id ?? 'idle'}
          used={known ? 1 - volume.free / volume.total : null}
          showUsed={showUsed}
          scanning={Boolean(scanning)}
          current={volume?.root ?? ''}
          drives={overview.drives.filter((d) => d.ready).map((d) => d.root)}
          onChoose={choose}
          onPress={() => (scanning ? navigate('tasks') : setShowUsed((v) => !v))}
        />
      }
    >
      <div className="volumes" role="toolbar" aria-label="选择磁盘">
        {overview.drives.map((d) => (
          <button
            type="button"
            className="drive-tab"
            aria-pressed={d.root === volume?.root}
            disabled={!d.ready || Boolean(scanning)}
            title={d.label || d.root}
            key={d.root}
            onClick={() => choose(d.root)}
          >
            <HardDrive size={17} aria-hidden="true" />
            {d.root.replace(/\\$/, '')}
            {!d.ready ? ' 未就绪' : ''}
          </button>
        ))}
        <button
          className="cn-plain"
          type="button"
          aria-label="刷新磁盘"
          title="刷新磁盘"
          onClick={refresh}
        >
          <RotateCw aria-hidden="true" />
        </button>
      </div>
      <h1>
        {volume ? volume.label || '本地磁盘' : selected ? '磁盘已断开' : '无可用磁盘'}
        {ready && (showUsed ? ' · 已用空间' : ' · 可用空间')}
      </h1>
      <div className="cn-value">
        {capacity}
        <small>{unit}</small>
      </div>
      <div className="disk-summary">
        {known ? (
          <>
            共 {bytes(volume.total)}
            <i />
            {showUsed ? '可用 ' + bytes(volume.free) : '已用 ' + bytes(volume.total - volume.free)}
            <i />
            {volume.format}
          </>
        ) : ready ? (
          '暂无容量读数'
        ) : (
          '请连接磁盘后刷新'
        )}
      </div>
      <div className="scan-actions">
        <button
          data-testid="home-scan"
          type="button"
          className="primary disk-primary"
          disabled={!scanning && (busy || !ready)}
          onClick={() => {
            if (scanning) navigate('tasks');
            else if (volume) scan(volume.root);
          }}
        >
          {scanning ? <Activity size={20} /> : <Play size={19} />}
          {cta}
        </button>
        {current && (
          <button
            type="button"
            className="disk-last"
            data-testid="last-result"
            aria-label={'查看' + scope.kind + ' ' + current.roots.join('、')}
            title={current.roots.join('、') + ' ' + date(current.created)}
            onClick={() => navigate('analysis')}
          >
            <Search size={18} aria-hidden="true" />
            <span>{scope.completeDisk ? '上次结果' : scope.kind}</span>
            {readable && (
              <small>
                {last.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}
              </small>
            )}
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="disk-links">
        <button
          type="button"
          data-testid="nav-history"
          className="cn-plain"
          onClick={() => navigate('history')}
        >
          <History aria-hidden="true" />
          历史对比
        </button>
        <button
          type="button"
          data-testid="nav-operations"
          className="cn-plain"
          onClick={() => navigate('operations')}
        >
          <ListChecks aria-hidden="true" />
          操作记录
        </button>
      </div>
    </Hub>
  );
}
