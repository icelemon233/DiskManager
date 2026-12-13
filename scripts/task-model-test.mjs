import assert from 'node:assert/strict';
import {
  groupTasks,
  taskPriority,
  taskStatus,
  taskTitle,
  canCancel,
} from '../src/features/tasks/model.ts';
import { progressValue } from '../src/shared/progress.ts';
const job = (id, kind, state, extra = {}) => ({
  id,
  kind,
  state,
  phase: '',
  completed: 0,
  total: null,
  issues: 0,
  error: null,
  result: null,
  started: 1,
  ...extra,
});
const scan = job('scan-d', 'scan', 'complete', {
  roots: ['D:\\'],
  childIds: ['save-d'],
  snapshotId: 'snapshot-d',
  analysisMs: 4890,
  finished: 10,
});
const save = job('save-d', 'snapshot-save', 'queued', {
  parentId: scan.id,
  snapshotId: scan.snapshotId,
  started: 2,
});
let flows = groupTasks([save, scan]);
assert.equal(flows.length, 1);
assert.equal(flows[0].state, 'queued');
assert.equal(flows[0].active, true);
assert.equal(taskStatus(flows[0]), '等待保存记录');
assert.equal(taskTitle(flows[0]), '扫描 D:');
assert.equal(canCancel(flows[0]), false);
assert.equal(
  groupTasks([scan])[0].state,
  'queued',
  'missing child must not briefly report completion',
);
assert.equal(groupTasks([scan])[0].waitingForChild, true);
const other = job('scan-e', 'scan', 'running', { roots: ['E:\\'], started: 4 });
const queued = job('duplicate', 'duplicates', 'queued', { started: 9, total: 100 });
flows = groupTasks([queued, other, scan, { ...save, state: 'running' }]);
assert.equal(flows.length, 3);
assert.equal(
  [...flows].sort((a, b) => taskPriority(a) - taskPriority(b))[0].id,
  other.id,
  'new queued job cannot displace running work',
);
assert.equal(flows.find((flow) => flow.id === scan.id).stages.length, 2);
let completed = groupTasks([scan, { ...save, state: 'complete', finished: 35 }])[0];
assert.equal(completed.active, false);
assert.equal(completed.finished, 35);
assert.equal(taskStatus(completed), '已完成');
const failure = { ...save, state: 'failed', error: '无法写入记录文件', finished: 22 };
let failed = groupTasks([scan, failure])[0];
assert.equal(failed.state, 'failed');
assert.equal(taskStatus(failed), '保存失败');
assert.equal(taskPriority(failed), 0);
assert.equal(failed.unread[0].id, save.id);
failed = groupTasks([scan, { ...failure, acknowledged: true }])[0];
assert.equal(failed.unread.length, 0);
assert.equal(failed.failures.length, 1, 'reading does not erase failure history');
assert.equal(taskPriority(failed), 4);
assert.equal(
  progressValue(job('count', 'duplicates', 'running', { completed: 26848, total: 50953 })).percent,
  52.6,
);
for (const values of [
  { completed: 105, total: 100 },
  { completed: -1, total: 100 },
  { completed: 0, total: 0 },
  { completed: 0, total: Infinity },
  { completed: NaN, total: 100 },
]) {
  assert.equal(progressValue(job('invalid', 'scan', 'running', values)).percent, null);
}
console.log(
  'PASS task grouping, delayed child, concurrent scan identity, priority, acknowledgement and accurate progress',
);

const { readViewPreference, readDimension, saveViewPreference, onViewPreferenceFailure } =
  await import('../src/shared/viewPreferences.ts');
let storageWrites = 0;
let warnings = 0;
globalThis.window = {
  localStorage: {
    getItem(key) {
      if (key === 'disk-layout') throw new Error('access denied');
      return key === 'disk-table-width' ? 'Infinity' : '-4';
    },
    setItem() {
      storageWrites++;
      throw new Error('quota exceeded');
    },
  },
};
const off = onViewPreferenceFailure(() => {
  warnings++;
});
assert.equal(readViewPreference('disk-layout'), null);
saveViewPreference('disk-layout', 'map');
assert.equal(storageWrites, 0, 'preserve unreadable choices');
assert.equal(readDimension('disk-table-width', 0), 0);
assert.equal(readDimension('disk-table-height', 360), 360);
saveViewPreference('disk-table-height', '360');
assert.equal(storageWrites, 1);
assert.equal(warnings, 1);
off();
delete globalThis.window;
console.log('PASS blocked view preferences, invalid dimensions and failed writes');
