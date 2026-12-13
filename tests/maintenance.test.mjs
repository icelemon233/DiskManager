import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { startMaintenance, validRequest, ready } from '../desktop/maintenance.cjs';

const request = () => ({
  schema: 1,
  product: 'DiskManager',
  owner: randomUUID(),
  pid: process.pid,
  nonce: randomUUID(),
  action: 'inspect',
  updatedAt: new Date().toISOString(),
});
test('maintenance accepts only fresh product and process scoped requests', () => {
  const req = request();
  assert.equal(validRequest(req, process.pid), true);
  for (const bad of [
    { product: 'Other' },
    { pid: 0 },
    { nonce: 'x' },
    { owner: null },
    { action: 'anything' },
    { updatedAt: 'invalid' },
    { updatedAt: new Date(Date.now() - 60000).toISOString() },
  ]) {
    assert.equal(validRequest({ ...req, ...bad }, process.pid), false);
  }
  assert.equal(ready({ healthy: true, busy: false }), false);
});
test('disk exit checks busy and dirty state twice, ignores duplicate requests and preserves open dialogs', async () => {
  const dir = await mkdtemp(path.resolve('.runtime', 'maintenance-check-'));
  let attempts = 0;
  let reads = 0;
  const idle = { healthy: true, unsaved: false, busy: false, windowState: 'tray' };
  let state = idle;
  let second;
  const handler = startMaintenance({
    directory: dir,
    version: '1.4.0',
    observe: async () => {
      reads++;
      return reads === 2 && second ? second : state;
    },
    exit: () => {
      attempts++;
    },
  });
  async function send(action = 'inspect') {
    reads = 0;
    const next = { ...request(), action };
    await writeFile(path.join(dir, 'maintenance-request.json'), JSON.stringify(next));
    await handler.tick();
    const reply = JSON.parse(await readFile(path.join(dir, 'maintenance.json'), 'utf8'));
    assert.equal(reply.requestNonce, next.nonce);
    assert.equal(reply.windowState, 'tray');
  }
  try {
    await send();
    for (const flag of [{ unsaved: true }, { busy: true }, { healthy: false }]) {
      state = { ...idle, ...flag };
      await send('exit');
      state = idle;
      second = { ...idle, ...flag };
      await send('exit');
      second = undefined;
    }
    assert.equal(attempts, 0);
    await send('exit');
    await handler.tick();
    assert.equal(attempts, 1);
  } finally {
    await handler.stop();
    await rm(dir, { recursive: true, force: true });
  }
});
