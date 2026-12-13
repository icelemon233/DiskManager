import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resultScope,
  taskTime,
  shortPath,
  recordTime,
  trendPositions,
} from '../src/shared/presentation.ts';

test('relative display keeps parent paths distinct and respects directory boundaries', () => {
  const roots = ['D:\\需求\\归档\\'];
  assert.equal(shortPath('d:\\需求\\归档\\甲\\同名.zip', roots), '甲\\同名.zip');
  assert.equal(shortPath('D:\\需求\\归档\\乙\\同名.zip', roots), '乙\\同名.zip');
  assert.equal(shortPath('D:\\需求\\归档外\\同名.zip', roots), 'D:\\需求\\归档外\\同名.zip');
  assert.ok(
    shortPath('D:\\projects\\very-long-directory-name\\folder\\readme.md').endsWith(
      '\\folder\\readme.md',
    ),
  );
});
test('same-second records retain milliseconds and imported replicas stay distinguishable', () => {
  const records = [
    { created: 1700000000123, id: 'a' },
    { created: 1700000000123, id: 'b', imported: true },
    { created: 1700000000456, id: 'c' },
  ];
  const times = records.map((record) => recordTime(record, records));
  assert.equal(new Set(times).size, 3);
  assert.ok(times[1].includes('导入'));
});
test('identical samples occupy separate trend positions at the same value', () => {
  const snapshots = [
    { allocated: 2048, created: 1000 },
    { allocated: 2048, created: 1000 },
    { allocated: 4096, created: 2500 },
  ];
  const [a, b, c] = trendPositions(snapshots);
  assert.equal(a.y, b.y);
  assert.ok(a.x < b.x && b.x < c.x && c.y < b.y);
  assert.deepEqual(trendPositions([]), []);
  assert.equal(trendPositions([snapshots[0]])[0].x, 50);
});

test('the scan root is distinguishable from its contents in history differences', () => {
  const root = 'D:\\Projects\\some-long-folder-name\\用户文件';
  assert.equal(shortPath(root, [root]), '用户文件');
  assert.equal(shortPath(root + '\\', [root]), '用户文件');
  assert.equal(shortPath('D:\\', ['D:\\']), 'D:');
});

test('selected scan target never re-labels an existing drive, folder or imported snapshot', () => {
  const folder = { roots: ['D:\\sample\\archive'], status: 'complete', imported: false };
  const info = resultScope(folder, 'C:\\');
  assert.equal(info.sameDisk, false);
  assert.equal(info.path, 'D:\\sample\\archive');
  assert.equal(info.kind, '目录结果');
  assert.equal(info.completeDisk, false);
  assert.equal(resultScope(folder, 'd:\\').sameDisk, true);
  const disk = { ...folder, roots: ['D:\\'] };
  assert.equal(resultScope(disk, 'D:\\').completeDisk, true);
  assert.equal(resultScope({ ...disk, status: 'partial' }, 'D:\\').completeDisk, false);
  assert.equal(resultScope({ ...disk, imported: true }, 'D:\\').kind, '导入快照');
  assert.equal(resultScope({ ...disk, roots: ['D:\\', 'C:\\'] }, 'C:\\').sameDisk, false);
  assert.equal(resultScope(null, 'C:\\').sameDisk, false);
});
test('same-second tasks have distinct compact timestamps', () => {
  assert.notEqual(taskTime(1700000000010, true, true), taskTime(1700000000011, true, true));
  assert.equal(taskTime(0, true, true), '—');
});
