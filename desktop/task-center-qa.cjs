const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
async function runTaskCenterQa({ win, client, directory, wait, click, capture }) {
  const checks = [],
    acks = [],
    cancellations = [];
  const previous = await client.call('jobs.list'),
    original = client.call;
  const overview = await client.call('overview');
  const js = (code) => win.webContents.executeJavaScript(code);
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let jobs = [];
  const base = (id, kind, state, patch = {}) => ({
    id,
    kind,
    state,
    phase: '',
    completed: 0,
    total: null,
    issues: 0,
    error: null,
    result: null,
    started: Date.now(),
    finished: null,
    acknowledged: false,
    childIds: [],
    ...patch,
  });
  function publish(value) {
    jobs = value;
    win.webContents.send('disk:event', { name: 'jobs', data: jobs });
  }
  const nav = (name) =>
    click(
      "Array.from(document.querySelectorAll('.sidebar nav button')).find(button=>button.textContent===" +
        JSON.stringify(name) +
        ')',
    );
  async function snapshot(name) {
    await capture(name);
    checks.push({ name, passed: true });
  }
  async function outside() {
    win.focus();
    win.webContents.focus();
    const point = await js(
      "(()=>{const element=document.querySelector('.page-slot:not([hidden]) h1')||document.querySelector('.toolbar input');const r=element.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};})()",
    );
    win.webContents.sendInputEvent({ type: 'mouseMove', ...point });
    win.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', ...point });
    win.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', ...point });
    await delay(180);
    await fs.writeFile(
      path.join(directory, 'dismiss-debug.json'),
      JSON.stringify(
        await js(
          "({open:!!document.querySelector('.task-popover:popover-open'),entry:document.querySelector('.task-entry')?.textContent,focused:document.activeElement?.outerHTML,hasFocus:document.hasFocus()})",
        ),
        null,
        2,
      ),
    );
  }
  async function entryText(text) {
    await wait(
      "document.querySelector('.task-entry')?.textContent.includes(" + JSON.stringify(text) + ')',
    );
  }
  async function open() {
    await click("document.querySelector('.task-entry')");
    await wait("!!document.querySelector('.task-popover:popover-open')");
  }
  async function measured(percent) {
    await wait(
      "document.querySelector('.task-entry [role=progressbar]')?.getAttribute('aria-valuenow') === " +
        JSON.stringify(String(percent)),
    );
    await wait(
      "(()=>{const bar=document.querySelector('.task-entry-track');return !!bar&&Math.abs(bar.querySelector('i').getBoundingClientRect().width/bar.getBoundingClientRect().width*100-" +
        percent +
        ')<1;})()',
    );
  }
  async function loading() {
    await wait("!!document.querySelector('.task-entry .loading-spinner')");
    assert.equal(await js("!!document.querySelector('.task-entry [role=progressbar]')"), false);
  }
  try {
    client.call = async function (method, params) {
      if (method === 'jobs.acknowledge' && jobs.some((job) => job.id === params.id)) {
        acks.push(params.id);
        publish(jobs.map((job) => (job.id === params.id ? { ...job, acknowledged: true } : job)));
        return true;
      }
      if (method === 'jobs.cancel' && jobs.some((job) => job.id === params.id)) {
        cancellations.push(params.id);
        publish(
          jobs.map((job) =>
            job.id === params.id ? { ...job, state: 'cancelled', finished: Date.now() } : job,
          ),
        );
        return true;
      }
      return original.call(this, method, params);
    };
    win.focus();
    win.webContents.focus();
    win.setSize(1440, 940);
    await nav('空间分析');
    if (await js("document.querySelector('.app-shell').classList.contains('unpinned')")) {
      await js(
        "document.querySelector('.sidebar').dispatchEvent(new MouseEvent('mouseover',{bubbles:true,relatedTarget:document.body}))",
      );
      await click("document.querySelector('.pin-button')");
    }
    await js("window.diskManager.preferences({theme:'light'})");
    let scan = base('qa-scan-d', 'scan', 'running', {
      roots: ['D:\\'],
      phase: '扫描 D:\\测试目录',
    });
    publish([scan]);
    await entryText('扫描 D:');
    await loading();
    await snapshot('task-scan-loading');
    const save = base('qa-save-d', 'snapshot-save', 'queued', {
      parentId: scan.id,
      roots: ['D:\\'],
      snapshotId: overview.current?.id ?? 'qa-snapshot',
      phase: '等待保存记录',
    });
    scan = {
      ...scan,
      state: 'complete',
      finished: Date.now(),
      childIds: [save.id],
      snapshotId: save.snapshotId,
      analysisMs: 4890,
    };
    publish([scan]);
    await entryText('等待保存记录');
    assert.equal(await js("document.querySelector('.sidebar-task').dataset.state"), 'queued');
    publish([save, scan]);
    await entryText('等待保存记录');
    assert.equal(await js("!!document.querySelector('.task-entry .loading-spinner')"), false);
    assert.equal(await js("!!document.querySelector('.job-strip')"), false);
    assert.equal(
      await js(
        "Array.from(document.querySelectorAll('.toast')).some(el=>el.textContent.includes('扫描已完成'))",
      ),
      false,
    );
    await open();
    await wait("document.querySelectorAll('.task-popover [data-flow-id]').length===1");
    assert.equal(await js("document.querySelectorAll('.task-popover [data-stage-id]').length"), 2);
    assert.equal(await js("document.querySelectorAll('.task-popover .task-cancel').length"), 0);
    await snapshot('task-save-queued');
    let saving = { ...save, state: 'running', phase: '保存分析记录', completed: 231759 };
    publish([scan, saving]);
    await entryText('正在保存记录');
    await loading();
    await wait("document.querySelector('.task-popover').textContent.includes('4.89 秒')");
    const bounds = await js(
      "(()=>{const p=document.querySelector('.task-popover').getBoundingClientRect(),a=document.querySelector('.sidebar').getBoundingClientRect();return {left:p.left,right:p.right,top:p.top,bottom:p.bottom,sidebarRight:a.right,width:innerWidth,height:innerHeight};})()",
    );
    assert.ok(
      bounds.left >= bounds.sidebarRight &&
        bounds.right <= bounds.width &&
        bounds.top >= 44 &&
        bounds.bottom <= bounds.height,
    );
    if (overview.current)
      assert.equal(
        await js("document.querySelector('.task-popover').textContent.includes('结果可查看')"),
        true,
      );
    await snapshot('task-save-details-light');
    await nav('后台任务');
    await wait("document.querySelector('.tasks-page').offsetHeight>0");
    assert.equal(await js("document.querySelectorAll('.tasks-page [data-flow-id]').length"), 1);
    await snapshot('task-page-merged');
    await nav('空间分析');
    let duplicate = base('qa-duplicates', 'duplicates', 'running', {
      started: Date.now() + 10,
      completed: 26848,
      total: 50953,
      phase: 'D:\\测试目录\\文件.bin',
    });
    publish([scan, saving, duplicate]);
    await entryText('内容查重');
    await measured(52.6);
    assert.equal(await js("document.querySelector('.task-count').textContent"), '2');
    const queued = base('qa-queued', 'export', 'queued', { started: Date.now() + 20 });
    publish([scan, saving, duplicate, queued]);
    await measured(52.6);
    assert.equal(await js("document.querySelector('.task-count').textContent"), '3');
    await snapshot('task-multiple-priority');
    win.setSize(920, 680);
    await js("window.diskManager.preferences({theme:'dark'})");
    await measured(52.6);
    await snapshot('task-percent-dark-narrow');
    for (const [name, values] of [
      ['zero', { completed: 0, total: 100 }],
      ['outside-total', { completed: 105, total: 100 }],
      ['unknown', { completed: 12345, total: null }],
      ['invalid', { completed: NaN, total: 100 }],
      ['infinite', { completed: 1, total: Infinity }],
      ['zero-total', { completed: 0, total: 0 }],
    ]) {
      duplicate = { ...duplicate, ...values };
      publish([duplicate]);
      if (name === 'zero') await measured(0);
      else await loading();
      await snapshot('task-progress-' + name);
    }
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await wait(
      "getComputedStyle(document.querySelector('.task-entry .loading-spinner')).animationName==='none'",
    );
    await snapshot('task-reduced-motion');
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
    win.webContents.debugger.detach();
    duplicate = { ...duplicate, completed: 26848, total: 50953 };
    publish([scan, saving, duplicate]);
    await measured(52.6);
    await click("document.querySelector('.pin-button')");
    await wait("!document.querySelector('.sidebar').classList.contains('expanded')");
    assert.equal(await js("document.querySelector('.sidebar').getBoundingClientRect().width"), 56);
    assert.ok(await js("document.querySelector('.task-entry').getBoundingClientRect().width>=36"));
    await snapshot('task-collapsed-sidebar');
    await js(
      "document.querySelector('.sidebar').dispatchEvent(new MouseEvent('mouseover',{bubbles:true,relatedTarget:document.body}))",
    );
    await wait("document.querySelector('.sidebar').classList.contains('expanded')");
    await open();
    await js(
      "document.querySelector('.sidebar').dispatchEvent(new MouseEvent('mouseout',{bubbles:true,relatedTarget:document.querySelector('.main-content')}))",
    );
    await delay(250);
    assert.equal(await js("document.querySelector('.sidebar').getBoundingClientRect().width"), 224);
    await snapshot('task-popover-keeps-sidebar');
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    await wait("!document.querySelector('.task-popover:popover-open')");
    assert.equal(await js("document.activeElement===document.querySelector('.task-entry')"), true);
    await outside();
    await js(
      "document.querySelector('.sidebar').dispatchEvent(new MouseEvent('mouseover',{bubbles:true,relatedTarget:document.body}))",
    );
    await click("document.querySelector('.pin-button')");
    win.setSize(1440, 940);
    await js("window.diskManager.preferences({theme:'light'})");
    const failed = { ...saving, state: 'failed', finished: Date.now(), error: '无法写入记录文件' };
    publish([scan, failed, duplicate]);
    await entryText('保存失败');
    assert.equal(acks.length, 0, 'Hidden task details must not mark failures read');
    assert.equal(
      await js("!!document.querySelector('.error-banner')"),
      false,
      'Task failure should not duplicate a global error frame',
    );
    await snapshot('task-failure-retained');
    await open();
    await wait("document.querySelector('.task-popover').textContent.includes('无法写入记录文件')");
    await wait("document.querySelector('.task-popover .task-detail-card.failed')!=null");
    assert.deepEqual(acks, [save.id]);
    await snapshot('task-failure-details');
    await outside();
    await measured(52.6);
    await nav('后台任务');
    assert.equal(
      await js("!!document.querySelector('.tasks-page .task-detail-card.failed')"),
      true,
    );
    await nav('空间分析');
    publish([scan, saving]);
    await entryText('正在保存记录');
    await open();
    publish([scan, { ...saving, state: 'complete', finished: Date.now() }]);
    await entryText('已完成');
    await delay(4400);
    assert.equal(
      await js("!!document.querySelector('.task-entry')"),
      true,
      'Reading a completed task must keep it available',
    );
    await snapshot('task-complete-open');
    await outside();
    await wait("!document.querySelector('.task-entry')");
    await snapshot('task-complete-hidden');
    const quick = base('qa-quick', 'export', 'complete', {
      completed: 1,
      total: 1,
      finished: Date.now(),
    });
    publish([quick]);
    await entryText('已完成');
    await delay(4300);
    await wait("!document.querySelector('.task-entry')");
    checks.push({ name: 'four-second-completion-timeout', passed: true });
    const cancel = base('qa-cancel', 'duplicates', 'running', { completed: 40, total: 100 });
    publish([cancel]);
    await measured(40);
    await open();
    await click("document.querySelector('.task-popover .task-cancel')");
    await entryText('已取消');
    assert.deepEqual(cancellations, [cancel.id]);
    await outside();
    win.webContents.send('disk:event', { name: 'notice', data: '路径已复制' });
    await wait("document.querySelector('.toast')?.textContent==='路径已复制'");
    await snapshot('task-copy-feedback-preserved');
    assert.equal(await js("!!document.querySelector('.job-strip')"), false);
    const hidden = base('qa-hidden-failure', 'duplicates', 'running', {
      completed: 10,
      total: 100,
    });
    publish([hidden]);
    await nav('后台任务');
    await click("document.querySelector('.tasks-page .task-detail-toggle')");
    await click("document.querySelector('.tasks-page .task-detail-toggle')");
    win.minimize();
    publish([
      { ...hidden, state: 'failed', error: '隐藏窗口期间的读取错误', finished: Date.now() },
    ]);
    await delay(250);
    assert.equal(acks.includes(hidden.id), false, 'A hidden window must not acknowledge failure');
    win.restore();
    win.show();
    win.focus();
    win.webContents.focus();
    for (let attempt = 0; attempt < 40 && !acks.includes(hidden.id); attempt++) await delay(50);
    assert.equal(
      acks.includes(hidden.id),
      true,
      'Visible expanded error is acknowledged after restore',
    );
    await snapshot('task-hidden-error-review');
    await fs.writeFile(
      path.join(directory, 'captures', 'task-center-checks.json'),
      JSON.stringify({ checks, acks, cancellations, passed: true }, null, 2),
    );
    return checks;
  } finally {
    if (win.webContents.debugger.isAttached()) {
      await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
      win.webContents.debugger.detach();
    }
    await js("document.querySelector('.task-popover:popover-open')?.hidePopover()");
    client.call = original;
    win.webContents.send('disk:event', { name: 'jobs', data: previous });
    win.webContents.send('disk:event', { name: 'notice', data: null });
  }
}
module.exports = { runTaskCenterQa };
