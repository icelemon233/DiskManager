import { bytes } from './api';
import { extensionColor } from './Treemap';
import type { Summary } from './types';

export function TypeSummary({
  summary,
  total,
  metric,
  select,
  showAll,
}: {
  summary: Summary | null;
  total: number;
  metric: 'allocated' | 'size';
  select: (extension: string) => void;
  showAll: () => void;
}) {
  const rows = [...(summary?.types ?? [])].sort((a, b) => b[metric] - a[metric]).slice(0, 6);
  const other = Math.max(0, total - rows.reduce((sum, type) => sum + type[metric], 0));
  return (
    <aside className="types-panel">
      <div className="panel-heading">
        <h2>文件类型</h2>
        <button className="text-button push-right" onClick={showAll}>
          全部类型
        </button>
      </div>
      <div className="type-list">
        {rows.map((type) => (
          <button
            className="type-row"
            key={type.extension}
            onClick={() => select(type.extension || '<none>')}
            title={`${type.count.toLocaleString()} 个文件`}
          >
            <i style={{ background: extensionColor(type.extension) }} />
            <span className="type-data">
              <span>
                {type.extension || '无扩展名'}
                <span className="number">{bytes(type[metric])}</span>
              </span>
              <span className="type-meter">
                <i
                  style={{
                    width: `${total ? Math.min(100, (type[metric] / total) * 100) : 0}%`,
                    background: extensionColor(type.extension),
                  }}
                />
              </span>
            </span>
          </button>
        ))}
        {summary && other > 0 && (
          <button className="type-row" onClick={showAll} title="查看其余类型">
            <i className="aggregate-swatch" />
            <span className="type-data">
              <span>
                其他<span className="number">{bytes(other)}</span>
              </span>
              <span className="type-meter">
                <i
                  className="aggregate-swatch"
                  style={{ width: `${total ? (other / total) * 100 : 0}%` }}
                />
              </span>
            </span>
          </button>
        )}
        {!summary && <span className="muted">正在读取类型…</span>}
      </div>
    </aside>
  );
}
