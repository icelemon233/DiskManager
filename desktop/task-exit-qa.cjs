const assert = require('node:assert/strict');
async function checkTaskExit(win, client) {
  const { dialog } = require('electron');
  const original = dialog.showMessageBox;
  const previous = await client.call('jobs.list');
  const checks = [];
  const base = {
    id: 'qa-exit-save',
    kind: 'snapshot-save',
    state: 'running',
    phase: '保存分析记录',
    completed: 10,
    total: null,
    issues: 0,
    error: null,
    result: null,
    started: Date.now(),
  };
  try {
    for (const state of ['running', 'queued', 'mixed']) {
      const jobs =
        state === 'mixed'
          ? [base, { ...base, id: 'qa-exit-running', kind: 'duplicates' }]
          : [{ ...base, state }];
      let prompt = null;
      dialog.showMessageBox = async (_window, options) => {
        prompt = options;
        return { response: 0, checkboxChecked: false };
      };
      client.emit('event', { name: 'jobs', data: jobs });
      await win.webContents.executeJavaScript("window.diskManager.window('quit')");
      for (let at = 0; at < 80 && !prompt; at++)
        await new Promise((resolve) => setTimeout(resolve, 25));
      assert.ok(prompt, 'Quit must describe unfinished tasks');
      assert.equal(
        prompt.message,
        state === 'mixed' ? '取消后台任务并退出？' : '等待保存完成后退出？',
      );
      assert.equal(prompt.buttons[1], state === 'mixed' ? '取消任务并退出' : '保存后退出');
      assert.equal(win.isDestroyed(), false);
      assert.equal(client.child.exitCode, null);
      checks.push({ state, message: prompt.message, buttons: prompt.buttons, passed: true });
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  } finally {
    dialog.showMessageBox = original;
    client.emit('event', { name: 'jobs', data: previous });
  }
  return checks;
}
module.exports = { checkTaskExit };
