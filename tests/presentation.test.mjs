import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shortPath, recordTime, trendPositions } from '../src/shared/presentation.ts';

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
