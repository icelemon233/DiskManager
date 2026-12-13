import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { NativeClient } = require('../desktop/native-client.cjs');
const root = path.resolve(import.meta.dirname, '..');
const [oldDir, newDir] = process.argv.slice(2);
if (![oldDir, newDir].every((dir) => dir && path.isAbsolute(dir)))
  throw new Error('Supply the old and new application payload directories.');
const work = path.join(root, '.runtime', 'roundtrip-' + randomUUID());
const files = path.join(work, '合成目录');
const state = path.join(work, 'state');
await fs.mkdir(files, { recursive: true });
await fs.mkdir(state);
await fs.writeFile(path.join(files, '报告.txt'), 'snapshot fixture');
const history = [];
const phases = [];
let savedRule;

async function awaitJob(client, id) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    const job = await client.call('jobs.result', { id });
    if (job.state === 'complete') return job.result;
    if (!['running', 'queued'].includes(job.state)) throw new Error(job.error ?? job.state);
    await pause(30);
  }
  throw new Error('Fixture operation did not complete.');
}

for (const [step, app] of [oldDir, newDir, oldDir, newDir].entries()) {
  const client = new NativeClient(path.join(app, 'resources/native'), state, app, {
    allowLegacyName: app === oldDir,
  });
  client.on('offline', () => {});
  try {
    const details = await client.call('meta');
    assert.equal(path.resolve(details.dataDirectory), state);
    const initial = await client.call('overview');
    assert.equal(initial.scanAuthorization.state, 'not-requested');
    if (step === 0) {
      savedRule = await client.call('rules.save', {
        id: '',
        name: '保留样本',
        roots: [files],
        pattern: '*.txt',
        extension: '.txt',
        minSize: 0,
        maxSize: null,
        olderDays: null,
        exclusions: [path.join(files, 'excluded')],
      });
      await client.call('preferences.save', {
        ...initial.preferences,
        retainCount: 17,
        preferredDirectories: [files],
      });
    } else {
      assert.equal(initial.preferences.retainCount, 17);
      assert.deepEqual(initial.preferences.preferredDirectories, [files]);
      assert.deepEqual(
        initial.rules.find((r) => r.id === savedRule.id),
        savedRule,
      );
      const snapshots = await client.call('history.list');
      for (const previous of history) {
        const saved = snapshots.find((s) => s.id === previous.id);
        assert.ok(saved && saved.pinned);
        assert.equal(saved.label, previous.label);
        const content = await client.call('summary', { snapshot: saved.id });
        assert.equal(content.count, previous.count);
        assert.equal(content.size, previous.size);
      }
      assert.equal(initial.current.id, history.at(-1).id);
      assert.equal((await client.call('summary')).count, history.at(-1).count);
      if (step === 1) await fs.writeFile(path.join(files, '样本2.txt'), 'second');
    }
    if (step < 2) {
      const scan = await client.call('scan.start', { roots: [files], fast: false });
      const snapshot = await awaitJob(client, scan.jobId);
      const timeout = Date.now() + 30000;
      while (
        (await client.call('jobs.list')).some((item) => ['running', 'queued'].includes(item.state))
      ) {
        if (Date.now() >= timeout) throw new Error('Persistence timed out.');
        await pause(30);
      }
      assert.equal(snapshot.count, step + 1);
      const label = '验证快照 ' + (step + 1);
      await client.call('history.update', { id: snapshot.id, label, pinned: true });
      history.push({ ...snapshot, label });
    } else if (step === 2) {
      await client.call('preferences.save', { ...initial.preferences, retainCount: 17 });
    } else {
      const diff = await client.call('history.diff', {
        older: history[0].id,
        newer: history[1].id,
        offset: 0,
      });
      assert.ok(diff.rows.some((row) => row.change === 'added' || row.kind === 'added'));
    }
    phases.push({ version: details.version, snapshots: history.length });
  } finally {
    await client.close();
  }
}
const result = {
  passed: true,
  phases,
  checks: [
    'application-specific state',
    'pinned history',
    'custom cleanup rules',
    'persistent indexes',
    'history comparison',
    'ordinary permissions',
  ],
};
await fs.writeFile(path.join(work, 'proof.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ...result, work }));
