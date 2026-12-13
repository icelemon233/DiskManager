import { FeedbackSwitch } from '../cinna/FeedbackSwitch';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, FolderPlus, Monitor, Moon, Save, Sun, Trash2 } from 'lucide-react';
import { bridge, call } from '../shared/api';
import { Empty, Modal, Select } from '../shared/components';
import type { Overview, Preferences, Theme, WindowPreferences } from '../shared/types';

export function Settings({
  overview,
  appearance,
  run,
  refresh,
}: {
  overview: Overview;
  appearance: WindowPreferences;
  run: (operation: () => Promise<unknown>) => void;
  refresh: () => void;
}) {
  const [tab, setTab] = useState('appearance');
  const [draft, setDraft] = useState<Preferences>(overview.preferences);
  const [baseline, setBaseline] = useState(JSON.stringify(overview.preferences));
  const baselineRef = useRef(baseline);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bulk, setBulk] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== baseline;
  useEffect(() => {
    const incoming = JSON.stringify(overview.preferences);
    setDraft((current) => {
      if (JSON.stringify(current) !== baselineRef.current) return current;
      baselineRef.current = incoming;
      setBaseline(incoming);
      return overview.preferences;
    });
  }, [JSON.stringify(overview.preferences)]);
  function change(patch: Partial<Preferences>) {
    setSaved(false);
    setDraft((value) => ({ ...value, ...patch }));
  }
  const directories = draft.preferredDirectories ?? [];
  function move(index: number, step: number) {
    const next = [...directories];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    change({ preferredDirectories: next });
  }
  return (
    <div className="page-body settings-page">
      <div className="page-heading">
        <h1>设置</h1>
      </div>
      <div className="tabs settings-tabs" role="tablist" aria-label="设置分类">
        {[
          { id: 'appearance', name: '外观与窗口' },
          { id: 'history', name: '历史记录' },
          { id: 'duplicates', name: '重复文件' },
        ].map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={tab === item.id}
            className={tab === item.id ? 'selected' : ''}
            onClick={() => setTab(item.id)}
          >
            {item.name}
          </button>
        ))}
      </div>
      <form
        className="settings-form"
        data-cinna-dirty={dirty || bulk !== null}
        onSubmit={(event) => {
          event.preventDefault();
          if (saving) return;
          setSaving(true);
          run(async () => {
            try {
              await call('preferences.save', draft);
              const value = JSON.stringify(draft);
              baselineRef.current = value;
              setBaseline(value);
              setSaved(true);
              refresh();
            } finally {
              setSaving(false);
            }
          });
        }}
      >
        <section className="settings-category" hidden={tab !== 'appearance'}>
          <h2>主题</h2>
          <div className="theme-options" role="group" aria-label="主题">
            {(
              [
                { id: 'system', name: '跟随系统', icon: Monitor },
                { id: 'light', name: '浅色', icon: Sun },
                { id: 'dark', name: '深色', icon: Moon },
              ] as const
            ).map((item) => (
              <button
                type="button"
                key={item.id}
                aria-pressed={appearance.theme === item.id}
                className={
                  'theme-choice ' + item.id + (appearance.theme === item.id ? ' selected' : '')
                }
                onClick={() => run(() => bridge().preferences({ theme: item.id as Theme }))}
              >
                <span>
                  <item.icon size={17} />
                  {item.name}
                </span>
              </button>
            ))}
          </div>
          <div className="setting-row">
            <span>交互音效</span>
            <FeedbackSwitch />
          </div>
          <div className="setting-row">
            <label>关闭窗口时</label>
            <Select
              value={appearance.closeBehavior}
              label="关闭窗口时"
              onChange={(value) =>
                run(() => bridge().preferences({ closeBehavior: value as 'tray' | 'quit' }))
              }
              options={[
                { value: 'tray', label: '进入系统托盘' },
                { value: 'quit', label: '退出应用' },
              ]}
            />
          </div>
        </section>
        <section className="settings-category" hidden={tab !== 'history'}>
          <h2>保留策略</h2>
          <label className="setting-row">
            每个扫描范围保留次数
            <input
              type="number"
              min="1"
              max="1000"
              required
              disabled={saving}
              value={draft.retainCount}
              onChange={(event) => change({ retainCount: Number(event.target.value) })}
            />
          </label>
          <label className="setting-row">
            容量上限（GiB）
            <input
              type="number"
              min="0.25"
              max="1024"
              step="0.25"
              required
              disabled={saving}
              value={draft.historyBudget / 1024 ** 3}
              onChange={(event) =>
                change({ historyBudget: Number(event.target.value) * 1024 ** 3 })
              }
            />
          </label>
          <p className="muted">固定记录不参与轮换。</p>
        </section>
        <section className="settings-category" hidden={tab !== 'duplicates'}>
          <div className="section-heading">
            <h2>优先保留目录</h2>
            <button type="button" disabled={saving} onClick={() => setBulk(directories.join('\n'))}>
              批量编辑
            </button>
          </div>
          <ol className="directory-priorities">
            {directories.map((path, index) => (
              <li key={path + index}>
                <span className="priority-number">{index + 1}</span>
                <span className="path" title={path}>
                  {path}
                </span>
                <div className="actions compact">
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={'上移 ' + path}
                    disabled={saving || index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={'下移 ' + path}
                    disabled={saving || index === directories.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={'移除 ' + path}
                    disabled={saving}
                    onClick={() =>
                      change({ preferredDirectories: directories.filter((_, at) => at !== index) })
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </li>
            ))}
          </ol>
          {!directories.length && <Empty>尚未设置优先保留目录</Empty>}
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              run(async () => {
                const roots = await bridge().folders();
                if (roots.length) {
                  setSaved(false);
                  setDraft((value) => ({
                    ...value,
                    preferredDirectories: [
                      ...new Set([...(value.preferredDirectories ?? []), ...roots]),
                    ],
                  }));
                }
              })
            }
          >
            <FolderPlus size={17} />
            添加目录
          </button>
        </section>
        {(tab !== 'appearance' || dirty) && (
          <div className="settings-save actions">
            <button type="submit" className="primary" disabled={!dirty || saving}>
              <Save size={17} />
              保存
            </button>
            {saved && <span role="status">已保存</span>}
          </div>
        )}
      </form>
      <section className="settings-about">
        <img src="./icon.png" alt="" width="56" height="56" />
        <div>
          <strong>DiskManager</strong>
          <p>{__APP_VERSION__} · Cinna</p>
        </div>
        <button className="push-right" onClick={() => bridge().window('quit')}>
          退出应用
        </button>
      </section>
      {bulk !== null && (
        <Modal title="批量编辑目录" onClose={() => setBulk(null)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const paths = bulk
                .split('\n')
                .map((path) => path.trim())
                .filter(Boolean);
              change({ preferredDirectories: [...new Set(paths)] });
              setBulk(null);
            }}
          >
            <label className="field">
              每行一个目录，按优先级从上到下排列
              <textarea
                rows={8}
                autoFocus
                value={bulk}
                onChange={(event) => setBulk(event.target.value)}
              />
            </label>
            <div className="modal-actions">
              <button type="button" onClick={() => setBulk(null)}>
                取消
              </button>
              <button type="submit" className="primary">
                应用
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
