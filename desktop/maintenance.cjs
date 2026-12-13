'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function validRequest(request, pid, now = Date.now()) {
  return (
    request?.schema === 1 &&
    request.product === 'DiskManager' &&
    request.pid === pid &&
    ['inspect', 'exit'].includes(request.action) &&
    uuid.test(request.owner) &&
    uuid.test(request.nonce) &&
    Math.abs(now - Date.parse(request.updatedAt)) <= 30000
  );
}

function ready(state) {
  return state?.healthy === true && state.busy === false && state.unsaved === false;
}

function startMaintenance({ directory, version, observe, exit }) {
  const requestFile = path.join(directory, 'maintenance-request.json');
  const statusFile = path.join(directory, 'maintenance.json');
  let last;
  let stopped = false;
  let pending;
  async function readRequest() {
    const stat = await fs.lstat(requestFile);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096) return;
    const req = JSON.parse(await fs.readFile(requestFile, 'utf8'));
    if (validRequest(req, process.pid)) return req;
  }
  async function respond() {
    const request = await readRequest();
    if (stopped || !request || request.nonce === last) return;
    const state = await observe();
    const current = await readRequest();
    if (
      stopped ||
      current?.nonce !== request.nonce ||
      current.action !== request.action ||
      current.owner !== request.owner
    )
      return;
    const temporary = path.join(directory, 'maintenance.' + randomUUID() + '.tmp');
    await fs.writeFile(
      temporary,
      JSON.stringify({
        ...state,
        schema: 1,
        product: 'DiskManager',
        version,
        pid: process.pid,
        executable: process.execPath,
        updatedAt: new Date().toISOString(),
        requestNonce: request.nonce,
      }),
      { flag: 'wx' },
    );
    try {
      await fs.rename(temporary, statusFile);
    } catch (error) {
      await fs.unlink(temporary).catch(() => {});
      throw error;
    }
    last = request.nonce;
    if (!stopped && request.action === 'exit' && ready(state) && ready(await observe())) {
      const latest = await readRequest();
      if (
        !stopped &&
        latest?.nonce === last &&
        latest.owner === request.owner &&
        latest.action === 'exit'
      )
        exit();
    }
  }
  function tick() {
    if (stopped || pending) return;
    pending = respond()
      .catch(() => {})
      .finally(() => {
        pending = undefined;
      });
    return pending;
  }
  const timer = setInterval(tick, 750);
  timer.unref();
  async function stop() {
    stopped = true;
    clearInterval(timer);
    await pending;
    // Leave the final reply until the installer reads it. Nonces are per
    // request, and the next process ignores replies for any other PID.
  }
  return { stop, tick };
}

module.exports = { startMaintenance, validRequest, ready };
