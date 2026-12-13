const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

async function runRedesignQa({ win, client, directory, wait, click, capture }) {
  const checks = [];
  const execute = (script) => win.webContents.executeJavaScript(script);
  const button = (scope, label) =>
    'Array.from(document.querySelectorAll(' +
    JSON.stringify(scope + ' button') +
    ')).find(button=>button.textContent===' +
    JSON.stringify(label) +
    ')';
  const navigate = (label) => click(button('.sidebar', label));
  const tab = (label) => click(button('.page-slot:not([hidden]) .tabs', label));
  const close = () =>
    click('document.querySelector(\'dialog[open] button[aria-label="关闭对话框"]\')');
  const setInput = async (selector, value) => {
    await execute(
      '(()=>{const input=document.querySelector(' +
        JSON.stringify(selector) +
        ");const setter=Object.getOwnPropertyDescriptor(input.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set;setter.call(input," +
        JSON.stringify(String(value)) +
        ");input.dispatchEvent(new Event('input',{bubbles:true}));})()",
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
  };
  let refreshId = 0;
  function refresh() {
    win.webContents.send('disk:event', {
      name: 'jobs',
      data: [
        {
          id: 'qa-redesign-' + ++refreshId,
          kind: 'authorization',
          state: 'complete',
          phase: '',
          completed: 0,
          total: null,
          issues: 0,
          error: null,
          started: Date.now(),
        },
      ],
    });
  }
  const originalOverview = await client.call('overview');
  const fixture = originalOverview.current.roots[0];
  assert.match(fixture, /[\\/]\.runtime[\\/]integration-[a-f0-9-]+[\\/]中文 fixture$/i);
  await navigate('设置');
  win.setSize(1440, 940);
  await tab('历史记录');
  await setInput(
    '.settings-category:not([hidden]) input',
    originalOverview.preferences.retainCount + 1,
  );
  await tab('重复文件');
  await click(button('.settings-category:not([hidden])', '批量编辑'));
  await setInput('dialog textarea', fixture + '\n' + path.join(fixture, 'Projects'));
  await click(button('dialog', '应用'));
  await click(
    'document.querySelector(\'.directory-priorities li:last-child button[aria-label^="上移"]\')',
  );
  await tab('历史记录');
  assert.equal(
    await execute("Number(document.querySelector('.settings-category:not([hidden]) input').value)"),
    originalOverview.preferences.retainCount + 1,
  );
  refresh();
  await new Promise((resolve) => setTimeout(resolve, 350));
  assert.equal(
    await execute("Number(document.querySelector('.settings-category:not([hidden]) input').value)"),
    originalOverview.preferences.retainCount + 1,
  );
  await capture('redesign-settings-history');
  await tab('重复文件');
  assert.equal(
    await execute("document.querySelector('.directory-priorities .path').textContent"),
    path.join(fixture, 'Projects'),
  );
  await capture('redesign-settings-directories');
  await click("document.querySelector('.settings-form button[type=submit]')");
  await wait("document.querySelector('.settings-save [role=status]')?.textContent === '已保存'");
  const saved = (await client.call('overview')).preferences;
  assert.equal(saved.retainCount, originalOverview.preferences.retainCount + 1);
  assert.deepEqual(saved.preferredDirectories, [path.join(fixture, 'Projects'), fixture]);
  checks.push(
    'settings categories preserve unsaved changes through refresh; reorder and save persist',
  );
  await client.call('preferences.save', originalOverview.preferences);
  refresh();
  await tab('外观与窗口');
  await click(button('.theme-options', '浅色'));
  await wait("document.documentElement.dataset.theme === 'light'");

  await navigate('清理');
  await tab('整理规则');
  await click(button('.page-slot:not([hidden])', '新建规则'));
  const name = 'QA rule ' + Date.now();
  await setInput('dialog input', name);
  await setInput('dialog textarea', fixture);
  await capture('redesign-rule-step1');
  await click(button('dialog', '下一步'));
  await wait("document.querySelector('.wizard-steps .current')?.textContent.includes('匹配条件')");
  await setInput('dialog input[placeholder="*.zip"]', '*.bin');
  await setInput('dialog input[placeholder=".zip"]', '.bin');
  await setInput('dialog textarea', path.join(fixture, 'Projects'));
  await capture('redesign-rule-step2');
  await click(button('dialog', '下一步'));
  await wait("!!document.querySelector('.rule-review')");
  await capture('redesign-rule-step3');
  await click(button('dialog', '上一步'));
  assert.equal(
    await execute('document.querySelector(\'dialog input[placeholder="*.zip"]\').value'),
    '*.bin',
  );
  await click(button('dialog', '下一步'));
  const originalCall = client.call;
  let rejectOnce = true;
  client.call = async function (method, params) {
    if (method === 'rules.save' && rejectOnce) {
      rejectOnce = false;
      throw Error('QA 保存失败');
    }
    return originalCall.call(this, method, params);
  };
  try {
    await click(button('dialog', '保存规则'));
    await wait("!!document.querySelector('.error-banner')");
    assert.equal(await execute("!!document.querySelector('dialog[open] .rule-review')"), true);
    await click("document.querySelector('.error-banner button')");
    await click(button('dialog', '保存规则'));
    await wait("!document.querySelector('dialog[open]')");
  } finally {
    client.call = originalCall;
  }
  const rule = (await client.call('overview')).rules.find((rule) => rule.name === name);
  assert.ok(rule);
  await click(
    "Array.from(document.querySelectorAll('.cleanup-source')).find(button=>button.textContent.includes(" +
      JSON.stringify(name) +
      '))',
  );
  await click(button('.cleanup-preview', '分析'));
  await wait("!!document.querySelector('.cleanup-preview-list .plan-row')");
  assert.equal(await execute("!!document.querySelector('dialog[open]')"), false);
  assert.equal(
    await execute("document.querySelectorAll('.cleanup-preview-list input[type=checkbox]').length"),
    0,
  );
  await capture('redesign-rule-preview');
  await click(button('.cleanup-preview', '继续确认'));
  await wait("!!document.querySelector('dialog[open] .plan-list')");
  await close();
  await client.call('rules.delete', { id: rule.id });
  refresh();
  checks.push(
    'three-step rule editing, back navigation, failed-save draft recovery, inline preview and separate confirmation',
  );

  await navigate('空间分析');
  await click('document.querySelector(\'button[aria-label="目录与文件表布局"]\')');
  await wait("!!document.querySelector('.tree-grid-row[data-position]')");
  assert.equal(
    await execute(
      "document.querySelector('.tree-grid-row[data-position]').getBoundingClientRect().height",
    ),
    40,
  );
  const surface = await execute(
    "(()=>{const table=getComputedStyle(document.querySelector('.tree-table')).backgroundColor;const root=getComputedStyle(document.body).backgroundColor;const el=document.createElement('i');el.style.background='var(--workspace)';document.body.append(el);const bg=getComputedStyle(el).backgroundColor;el.remove();return {table,bg,root};})()",
  );
  assert.equal(surface.table, surface.bg);
  await click('document.querySelector(\'.tree-grid-row[data-position="1"]\')');
  await click("document.querySelector('.selection-actions button[aria-haspopup=menu]')");
  await wait("!!document.querySelector('.action-menu:popover-open')");
  await execute(
    "document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))",
  );
  assert.equal(await execute('document.activeElement.textContent'), '移动');
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  await wait("!document.querySelector('.action-menu:popover-open')");
  checks.push('40px rows, workspace surface, contextual action keyboard navigation');

  let response = originalOverview;
  client.call = async function (method, params) {
    if (method === 'overview') return response;
    return originalCall.call(this, method, params);
  };
  try {
    for (const theme of ['light', 'dark']) {
      win.webContents.send('disk:event', {
        name: 'preferences',
        data: { theme, nativeTheme: theme, closeBehavior: 'quit', qa: true },
      });
      for (const ratio of [0.001, 0.684, 0.999]) {
        response = {
          ...originalOverview,
          current: { ...originalOverview.current, roots: ['Z:\\'] },
          drives: [
            {
              root: 'Z:\\',
              label: '测试磁盘',
              ready: true,
              total: 16 * 1024 ** 4,
              free: 16 * 1024 ** 4 * (1 - ratio),
              format: 'NTFS',
            },
          ],
        };
        refresh();
        await wait(
          "Math.abs(Number(document.querySelector('.capacity-track').getAttribute('aria-valuenow'))-" +
            ratio * 100 +
            ')<.01',
        );
        for (const size of [
          [1440, 940],
          [920, 680],
        ]) {
          win.setSize(...size);
          await new Promise((resolve) => setTimeout(resolve, 150));
          const bounds = await execute(
            "(()=>{const a=document.querySelector('.capacity-numbers > span').getBoundingClientRect();const b=document.querySelector('.capacity-numbers > strong').getBoundingClientRect();const bar=document.querySelector('.capacity-track').getBoundingClientRect();return {separated:a.right+8<=b.left,a:a.toJSON(),b:b.toJSON(),bar:bar.toJSON()};})()",
          );
          assert.equal(bounds.separated, true, JSON.stringify(bounds));
          await capture('redesign-capacity-' + theme + '-' + ratio + '-' + size[0]);
        }
      }
      win.focus();
      win.webContents.focus();
      await execute(
        "document.querySelector('.toolbar input').focus({preventScroll:true}); document.querySelector('.info-trigger').focus({preventScroll:true})",
      );
      await wait("!!document.querySelector('.info-tooltip:popover-open')");
      await capture('redesign-capacity-info-' + theme);
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
      await wait("!document.querySelector('.info-tooltip:popover-open')");
    }
  } finally {
    client.call = originalCall;
    refresh();
  }
  checks.push(
    '0.1%, 68.4%, 99.9% capacity and long values stay separate in both themes and window sizes; difference tooltip accessible',
  );

  for (const theme of ['light', 'dark']) {
    win.webContents.send('disk:event', {
      name: 'preferences',
      data: { theme, nativeTheme: theme, closeBehavior: 'quit', qa: true },
    });
    for (const label of ['历史对比', '重复文件', '清理', '操作记录', '后台任务', '设置']) {
      await navigate(label);
      win.setSize(920, 680);
      const overflow = await execute(
        "(()=>{const page=document.querySelector('.page-slot:not([hidden]) .page-body');return page.scrollWidth > page.clientWidth;})()",
      );
      assert.equal(overflow, false, label + ' overflows at minimum size');
      await capture('redesign-' + label + '-' + theme + '-narrow');
    }
  }
  await fs.writeFile(
    path.join(directory, 'captures', 'redesign-checks.json'),
    JSON.stringify({ checks, passed: true }, null, 2),
  );
}
module.exports = { runRedesignQa };
