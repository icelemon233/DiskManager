import type { Snapshot } from './types';

// Keep the end of long paths visible. Announcements and native tooltips retain the full path.
export function shortPath(path: string, roots: string[] = []) {
  const root = roots.length === 1 ? roots[0].replace(/\\+$/, '') : '';
  if (root && path.replace(/\\+$/, '').toLowerCase() === root.toLowerCase()) {
    return root.split('\\').at(-1) || '扫描根目录';
  }
  const relative =
    root && path.toLowerCase().startsWith(root.toLowerCase() + '\\')
      ? path.slice(root.length + 1)
      : path;
  const parts = relative.split('\\');
  if (parts.length < 4 || relative.length <= 38) return relative;
  return parts[0] + '\\…\\' + parts.slice(-2).join('\\');
}

export function recordTime(record: Snapshot, records: Snapshot[]) {
  const date = new Date(record.created);
  const sameSecond = records.some(
    (other) =>
      other.id !== record.id &&
      Math.floor(other.created / 1000) === Math.floor(record.created / 1000),
  );
  return (
    date.toLocaleString('zh-CN', { hour12: false }) +
    (sameSecond ? '.' + String(date.getMilliseconds()).padStart(3, '0') : '') +
    (record.imported ? ' · 导入' : '')
  );
}
export function trendPositions(records: Snapshot[]) {
  const minimum = Math.min(...records.map((r) => r.allocated));
  const maximum = Math.max(...records.map((r) => r.allocated));
  return records.map((record, i) => ({
    record,
    x: records.length < 2 ? 50 : 6 + (i / (records.length - 1)) * 88,
    y: maximum === minimum ? 50 : 82 - ((record.allocated - minimum) / (maximum - minimum)) * 64,
  }));
}

export function resultScope(snapshot: Snapshot | null, selected: string) {
  const roots = snapshot?.roots ?? [];
  const disks = roots.map((root) => root.match(/^[a-z]:\\/i)?.[0]?.toUpperCase());
  const sameDisk =
    !!selected && roots.length > 0 && disks.every((drive) => drive === selected.toUpperCase());
  const whole = roots.length === 1 && roots[0].length === 3 && !!disks[0];
  const partial = snapshot && !['complete', 'updated'].includes(snapshot.status);
  const kind = snapshot?.imported
    ? '导入快照'
    : partial
      ? '部分结果'
      : roots.length > 1
        ? '多位置结果'
        : whole
          ? '整盘结果'
          : '目录结果';
  const path =
    roots.length > 1
      ? shortPath(roots[0]) + ' 等 ' + roots.length + ' 个位置'
      : shortPath(roots[0] ?? '');
  return { sameDisk, whole, kind, path, completeDisk: whole && !snapshot?.imported && !partial };
}

export function taskTime(start: number, sameSecond: boolean, compact: boolean) {
  if (start <= 0 || !Number.isFinite(start)) return '—';
  const date = new Date(start);
  const time = compact
    ? date.toLocaleTimeString('zh-CN', { hour12: false })
    : date.toLocaleString('zh-CN', { hour12: false });
  return time + (sameSecond ? '.' + String(date.getMilliseconds()).padStart(3, '0') : '');
}
