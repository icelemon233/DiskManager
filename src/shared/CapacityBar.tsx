import { bytes } from './api';
import { InfoTip } from './Overlays';

export function CapacityBar({
  total,
  free,
  scanned,
}: {
  total: number;
  free: number;
  scanned?: number;
}) {
  const used = Math.max(0, total - free);
  const percent = total > 0 ? Math.min(100, (used / total) * 100) : 0;
  return (
    <section className="capacity-summary" aria-label="磁盘容量">
      <div className="capacity-labels">
        <span>
          磁盘容量{' '}
          {scanned != null && (
            <InfoTip label="磁盘容量差额">
              整盘扫描差额 {bytes(used - scanned)}
              <small>包含元数据、未读取内容及扫描期间的变化。</small>
            </InfoTip>
          )}
        </span>
        <span>可用 {bytes(Math.max(0, free))}</span>
      </div>
      <div className="capacity-visual">
        <div
          className="capacity-track"
          role="meter"
          aria-label="磁盘已用比例"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
        <div className="capacity-numbers">
          <span>
            {bytes(used)} / {bytes(total)}
          </span>
          <strong>{percent.toFixed(1)}%</strong>
        </div>
      </div>
    </section>
  );
}
