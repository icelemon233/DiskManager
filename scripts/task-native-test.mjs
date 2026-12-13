import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { NativeClient } = require('../desktop/native-client.cjs');
const root = path.resolve(import.meta.dirname, '..');
const directory = path.join(root, '.runtime', 'task-native-' + randomUUID());
const first = path.join(directory, 'first'),
  second = path.join(directory, 'second');
await fs.mkdir(first, { recursive: true });
await fs.mkdir(second, { recursive: true });
await fs.writeFile(path.join(first, 'sample.txt'), 'first fixture');
await fs.writeFile(path.join(second, 'sample.txt'), 'second fixture');
const client = new NativeClient(path.join(root, 'native/publish'), path.join(directory, 'state'));
client.on('offline', () => {});
async function finish(id, expected = 'complete') {
  const until = Date.now() + 30000;
  while (Date.now() < until) {
    const value = await client.call('jobs.result', { id });
    if (!['queued', 'running'].includes(value.state)) {
      assert.equal(value.state, expected, value.error);
      return value;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw Error('Job did not finish');
}
try {
  const a = await client.call('scan.start', { roots: [first], fast: false });
  const b = await client.call('scan.start', { roots: [second], fast: false });
  const scans = await Promise.all([finish(a.jobId), finish(b.jobId)]);
  for (const [index, scan] of scans.entries()) {
    assert.equal(scan.childIds.length, 1);
    const child = await finish(scan.childIds[0]);
    assert.equal(child.parentId, scan.id);
    assert.equal(child.snapshotId, scan.result.id);
    assert.deepEqual(child.roots, [index === 0 ? first : second]);
    assert.ok(child.finished >= child.started);
  }
  const failure = await client.call('scan.start', {
    roots: [path.join(directory, 'missing')],
    fast: false,
  });
  const failed = await finish(failure.jobId, 'failed');
  assert.ok(failed.error);
  assert.equal(failed.acknowledged, false);
  await client.call('jobs.acknowledge', { id: failed.id });
  assert.equal((await client.call('jobs.result', { id: failed.id })).acknowledged, true);
  for (let index = 0; index < 35; index++) {
    const preview = await client.call('export.start', {
      kind: 'csv',
      destination: path.join(directory, `export-${index}.csv`),
      query: {},
    });
    await finish(preview.jobId);
  }
  const listed = await client.call('jobs.list');
  assert.ok(
    listed.some((job) => job.id === failed.id && job.state === 'failed' && job.acknowledged),
    'Reviewed failure remains in the session task list',
  );
  assert.ok(listed.filter((job) => !job.parentId && job.state === 'complete').length <= 30);
  assert.ok(await fs.stat(path.join(second, 'sample.txt')), 'Export must preserve the source');
  await fs.writeFile(
    path.join(directory, 'checks.json'),
    JSON.stringify(
      {
        passed: true,
        checks: [
          'concurrent scan/save association',
          'failure acknowledgement without deleting record',
          'group retention and export',
        ],
        directory,
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ passed: true, directory }));
} finally {
  await client.close();
}
