import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, FolderPlus } from 'lucide-react';
import { bridge, bytes, call } from '../shared/api';
import { Modal } from '../shared/components';
import type { Rule } from '../shared/types';

export function RuleEditor({
  rule,
  close,
  saved,
  run,
}: {
  rule: Rule;
  close: () => void;
  saved: () => void;
  run: (operation: () => Promise<unknown>) => void;
}) {
  const [draft, setDraft] = useState(rule);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const roots = draft.roots.map((path) => path.trim()).filter(Boolean);
  const exclusions = draft.exclusions.map((path) => path.trim()).filter(Boolean);
  function next() {
    setError('');
    if (step === 0 && (!draft.name.trim() || !roots.length)) {
      setError('填写规则名称并添加至少一个目录。');
      return;
    }
    if (step === 0 && roots.some((path) => !/^(?:[a-z]:\\|\\\\[^\\]+\\[^\\]+)/i.test(path))) {
      setError('目录需要使用完整 Windows 路径。');
      return;
    }
    if (step === 1 && draft.maxSize != null && draft.maxSize < draft.minSize) {
      setError('最大大小不能小于最小大小。');
      return;
    }
    if (step === 1 && exclusions.some((path) => !/^(?:[a-z]:\\|\\\\[^\\]+\\[^\\]+)/i.test(path))) {
      setError('排除目录需要使用完整 Windows 路径。');
      return;
    }
    setStep((value) => value + 1);
  }
  return (
    <Modal
      title={rule.id ? '编辑规则' : '新建规则'}
      onClose={() => {
        if (!saving) close();
      }}
      wide
    >
      <ol className="wizard-steps" aria-label="规则编辑步骤">
        {['名称与目录', '匹配条件', '核对规则'].map((title, index) => (
          <li
            key={title}
            className={index === step ? 'current' : index < step ? 'complete' : ''}
            aria-current={index === step ? 'step' : undefined}
          >
            <span>{index < step ? <Check size={15} /> : index + 1}</span>
            {title}
          </li>
        ))}
      </ol>
      <form
        className="rule-editor"
        data-cinna-dirty="true"
        onSubmit={(event) => {
          event.preventDefault();
          if (step < 2) {
            next();
            return;
          }
          if (saving) return;
          setSaving(true);
          run(async () => {
            try {
              await call('rules.save', { ...draft, name: draft.name.trim(), roots, exclusions });
              saved();
              close();
            } finally {
              setSaving(false);
            }
          });
        }}
      >
        <div className="wizard-body">
          {step === 0 && (
            <div className="field-stack">
              <label className="field">
                规则名称
                <input
                  autoFocus
                  required
                  maxLength={200}
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              </label>
              <label className="field">
                目录，每行一个
                <textarea
                  required
                  rows={5}
                  value={draft.roots.join('\n')}
                  onChange={(event) =>
                    setDraft({ ...draft, roots: event.target.value.split('\n') })
                  }
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  run(async () => {
                    const paths = await bridge().folders();
                    setDraft((value) => ({
                      ...value,
                      roots: [...new Set([...value.roots.filter(Boolean), ...paths])],
                    }));
                  })
                }
              >
                <FolderPlus size={17} />
                添加目录
              </button>
            </div>
          )}
          {step === 1 && (
            <div className="field-stack">
              <div className="form-grid">
                <label className="field">
                  文件名通配符
                  <input
                    required
                    autoFocus
                    placeholder="*.zip"
                    value={draft.pattern}
                    onChange={(event) => setDraft({ ...draft, pattern: event.target.value })}
                  />
                </label>
                <label className="field">
                  扩展名
                  <input
                    placeholder=".zip"
                    value={draft.extension}
                    onChange={(event) => setDraft({ ...draft, extension: event.target.value })}
                  />
                </label>
                <label className="field">
                  至少 MiB
                  <input
                    required
                    type="number"
                    min="0"
                    step="any"
                    value={draft.minSize / 1024 ** 2}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        minSize: Math.round(Number(event.target.value) * 1024 ** 2),
                      })
                    }
                  />
                </label>
                <label className="field">
                  至多 MiB
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={draft.maxSize == null ? '' : draft.maxSize / 1024 ** 2}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        maxSize: event.target.value
                          ? Math.round(Number(event.target.value) * 1024 ** 2)
                          : null,
                      })
                    }
                  />
                </label>
                <label className="field">
                  修改距今至少（天）
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={draft.olderDays ?? ''}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        olderDays: event.target.value ? Number(event.target.value) : null,
                      })
                    }
                  />
                </label>
              </div>
              <label className="field">
                排除目录，每行一个
                <textarea
                  rows={3}
                  value={draft.exclusions.join('\n')}
                  onChange={(event) =>
                    setDraft({ ...draft, exclusions: event.target.value.split('\n') })
                  }
                />
              </label>
              <p className="muted">同时满足全部条件的文件才会列入预览。</p>
            </div>
          )}
          {step === 2 && (
            <div className="rule-review">
              <h3>{draft.name}</h3>
              <dl>
                <dt>目录</dt>
                <dd>
                  {roots.map((path) => (
                    <div className="path-wrap" key={path}>
                      {path}
                    </div>
                  ))}
                </dd>
                <dt>文件名</dt>
                <dd>{draft.pattern}</dd>
                {draft.extension && (
                  <>
                    <dt>扩展名</dt>
                    <dd>{draft.extension}</dd>
                  </>
                )}
                <dt>大小</dt>
                <dd>
                  {bytes(draft.minSize)} — {draft.maxSize == null ? '不限' : bytes(draft.maxSize)}
                </dd>
                {draft.olderDays != null && (
                  <>
                    <dt>修改时间</dt>
                    <dd>{draft.olderDays} 天以前</dd>
                  </>
                )}
                {exclusions.length > 0 && (
                  <>
                    <dt>排除目录</dt>
                    <dd>
                      {exclusions.map((path) => (
                        <div className="path-wrap" key={path}>
                          {path}
                        </div>
                      ))}
                    </dd>
                  </>
                )}
              </dl>
              <p className="muted">保存后可在清理页分析并预览文件。</p>
            </div>
          )}
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" disabled={saving} onClick={close}>
            取消
          </button>
          {step > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setError('');
                setStep((value) => value - 1);
              }}
            >
              <ArrowLeft size={16} />
              上一步
            </button>
          )}
          <button type="submit" className="primary" disabled={saving}>
            {step < 2 ? (
              <>
                下一步
                <ArrowRight size={16} />
              </>
            ) : (
              '保存规则'
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
