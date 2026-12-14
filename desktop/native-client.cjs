const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { EventEmitter } = require('node:events');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { existsSync } = require('node:fs');

class NativeClient extends EventEmitter {
  constructor(root, directory, applicationDirectory = root, { allowLegacyName = false } = {}) {
    super();
    this.pending = new Map();
    const helper = path.join(root, 'DiskManager - NTFS 快速扫描.exe');
    // The data migration test also runs the last installed version.
    let exe = helper;
    if (allowLegacyName && !existsSync(helper)) {
      const previous = path.join(root, 'DiskManager 磁盘扫描.exe');
      exe = existsSync(previous) ? previous : path.join(root, 'DiskManager.Native.exe');
    }
    this.child = spawn(exe, ['--data-dir', directory, '--application-dir', applicationDirectory], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let diagnostic = '';
    this.child.stderr.on('data', (chunk) => {
      diagnostic = (diagnostic + chunk).slice(-4000);
    });
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      let message;
      try {
        message = JSON.parse(line.replace(/^\uFEFF/, ''));
      } catch {
        return;
      }
      if (message.event) {
        this.emit('event', { name: message.event, data: message.data });
        return;
      }
      const pending = this.pending.get(message.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error));
      else pending.resolve(message.result);
    });
    const fail = (error = new Error(diagnostic || '本机服务连接已断开，请重新打开应用。')) => {
      if (this.offlineError) return;
      this.offlineError = error;
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(this.offlineError);
      }
      this.pending.clear();
      this.emit('offline', this.offlineError.message);
    };
    this.fail = fail;
    this.child.stdin.on('error', () => fail());
    this.child.on('error', fail);
    this.child.on('exit', (code) =>
      fail(new Error(diagnostic || `本机服务已关闭（${code}）。请重新打开应用。`)),
    );
  }
  call(method, params = {}) {
    if (!this.child.stdin.writable) this.fail();
    if (this.offlineError) return Promise.reject(this.offlineError);
    if (this.closing && method !== 'shutdown.prepare')
      return Promise.reject(new Error('本机服务正在退出。'));
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const json = JSON.stringify({ id, method, params });
      const timer = setTimeout(
        () => {
          this.pending.delete(id);
          reject(new Error('请求超时，请查看后台任务状态。'));
        },
        method === 'shutdown.prepare' ? 600000 : 150000,
      );
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.child.stdin.write(json + '\n', (error) => {
          if (error) this.fail();
        });
      } catch {
        this.fail();
      }
    });
  }
  close() {
    if (this.closePromise) return this.closePromise;
    this.closing = true;
    this.closePromise = (async () => {
      if (
        this.child.exitCode !== null ||
        this.child.signalCode !== null ||
        (this.offlineError && this.child.pid === undefined)
      )
        return;
      try {
        await this.call('shutdown.prepare');
        if (this.child.exitCode !== null || this.child.signalCode !== null) {
          if (this.child.exitCode === 0) return;
          throw new Error('本机服务退出异常，请检查操作记录。');
        }
        if (this.offlineError) throw this.offlineError;
        await new Promise((resolve, reject) => {
          const cleanup = () => {
            this.off('offline', onOffline);
            this.child.off('exit', onExit);
          };
          const onOffline = () => {
            if (this.child.exitCode !== null || this.child.signalCode !== null) return;
            cleanup();
            reject(this.offlineError);
          };
          const onExit = (code) => {
            cleanup();
            if (code === 0) resolve();
            else reject(new Error('本机服务退出异常，请检查操作记录。'));
          };
          this.on('offline', onOffline);
          this.child.once('exit', onExit);
          try {
            this.child.stdin.end();
          } catch (error) {
            this.fail();
            cleanup();
            reject(this.offlineError ?? error);
          }
        });
      } catch (error) {
        this.closing = false;
        this.closePromise = null;
        throw error;
      }
    })();
    return this.closePromise;
  }
}
module.exports = { NativeClient };
