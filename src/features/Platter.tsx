import { HardDrive } from 'lucide-react';
import { useRef, useState, type PointerEvent } from 'react';
import { feedback } from '../cinna/feedback';

const marks = Array.from({ length: 101 }, (_, i) => i);

type Grip = {
  id: number;
  origin: number;
  angle: number;
  offset: number;
  horizontal: boolean;
  moved: boolean;
};

interface Props {
  used: number | null;
  showUsed: boolean;
  drives: string[];
  current: string;
  scanning: boolean;
  onChoose: (root: string) => void;
  onPress: () => void;
}

export function Platter({ used, showUsed, drives, current, scanning, onChoose, onPress }: Props) {
  const percent = used === null ? null : Math.round((showUsed ? used : 1 - used) * 100);
  const grip = useRef<Grip | null>(null);
  const ignoreClick = useRef(false);
  const [step, setStep] = useState(0);
  const [turn, setTurn] = useState(0);
  const [dragging, setDragging] = useState(false);
  const canSelect = !scanning && drives.length > 1;
  const next = (direction: number) => {
    const index = drives.indexOf(current);
    return drives[(Math.max(index, 0) + direction + drives.length) % drives.length];
  };
  const change = (direction: number) => {
    const drive = next(direction);
    if (!drive || !canSelect) return;
    setTurn((angle) => angle + direction * 135);
    feedback('seek');
    onChoose(drive);
  };
  const toggle = () => {
    feedback('seek');
    setTurn((angle) => angle + 118);
    onPress();
  };
  const point = (event: PointerEvent<HTMLButtonElement>) => {
    const r = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - r.left - r.width / 2;
    const y = event.clientY - r.top - r.height / 2;
    return {
      angle: (Math.atan2(y, x) * 180) / Math.PI,
      x,
      center: Math.hypot(x, y) < r.width * 0.13,
    };
  };
  const clear = (button: HTMLButtonElement) => {
    grip.current = null;
    setStep(0);
    setDragging(false);
    button.parentElement?.style.removeProperty('--scratch');
  };
  const caption = scanning
    ? '查看扫描进度'
    : canSelect
      ? '轻按切换已用与可用空间，转动切换磁盘'
      : '切换已用与可用空间';
  const preview = step && canSelect ? next(step) : null;
  return (
    <div
      className="storage-platter"
      data-scanning={scanning}
      data-grip={dragging}
      style={{ '--platter-turn': turn + 'deg' } as React.CSSProperties}
    >
      <svg className="volume-scale" viewBox="0 0 500 500" aria-hidden="true">
        <circle
          cx="250"
          cy="250"
          r="238"
          pathLength={100}
          strokeDasharray="75 100"
          stroke="var(--cn-rule)"
          transform="rotate(135 250 250)"
          strokeWidth={5}
          strokeLinecap="round"
          fill="none"
        />
        {percent !== null && (
          <circle
            cx="250"
            cy="250"
            r="238"
            pathLength={100}
            strokeDasharray={percent * 0.75 + ' 100'}
            stroke="var(--disk-hue)"
            transform="rotate(135 250 250)"
            strokeWidth={6}
            strokeLinecap="round"
            fill="none"
          />
        )}
        {marks.map((m) => (
          <path
            key={m}
            d={'M250 22v' + (m % 5 ? 5 : 11)}
            transform={`rotate(${225 + m * 2.7} 250 250)`}
            strokeWidth={m % 5 ? 1.35 : 2}
            strokeLinecap="round"
            stroke={percent !== null && m <= percent ? 'var(--disk-hue)' : 'var(--cn-sub)'}
            opacity={percent !== null && m <= percent ? 1 : 0.44}
          />
        ))}
        {percent !== null && (
          <circle
            cx={250}
            cy={12}
            r={8.5}
            transform={`rotate(${225 + percent * 2.7} 250 250)`}
            fill="var(--disk-hue)"
            stroke="var(--cn-paper)"
            strokeWidth={3}
          />
        )}
      </svg>
      <div className="disk-shell">
        <div className="disk-surface">
          <div className="disk-hole">
            <HardDrive aria-hidden="true" strokeWidth={1.7} />
          </div>
        </div>
        <div className="disk-arm">
          <i />
          <b />
        </div>
      </div>

      <div className="disk-caption" aria-live="polite">
        {preview ? (
          <strong>{preview.replace(/\\$/, '')}</strong>
        ) : scanning ? (
          '查看扫描进度'
        ) : (
          <>
            {showUsed ? '已用' : '可用'} <strong>{percent === null ? '—' : percent + '%'}</strong>
          </>
        )}
      </div>
      <button
        type="button"
        className="platter-control"
        disabled={!scanning && !canSelect && used === null}
        aria-label={caption}
        title={caption}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary || grip.current) return;
          ignoreClick.current = false;
          if (scanning) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const p = point(event);
          grip.current = {
            id: event.pointerId,
            origin: p.x,
            horizontal: p.center,
            angle: p.angle,
            offset: 0,
            moved: false,
          };
          setDragging(true);
        }}
        onPointerMove={(event) => {
          const g = grip.current;
          if (!g || g.id !== event.pointerId || scanning) return;
          const p = point(event);
          if (g.horizontal) g.offset = (p.x - g.origin) * 0.82;
          else if (!p.center) g.offset += ((p.angle - g.angle + 540) % 360) - 180;
          g.angle = p.angle;
          if (Math.abs(g.offset) > 6) g.moved = true;
          event.currentTarget.parentElement?.style.setProperty('--scratch', g.offset + 'deg');
          setStep(Math.abs(g.offset) < 18 ? 0 : Math.sign(g.offset));
        }}
        onPointerUp={(event) => {
          const g = grip.current;
          if (!g || g.id !== event.pointerId) return;
          ignoreClick.current = g.moved;
          clear(event.currentTarget);
          if (!scanning && Math.abs(g.offset) >= 18) {
            if (canSelect) change(Math.sign(g.offset));
            else if (used !== null) toggle();
          }
        }}
        onLostPointerCapture={(event) => {
          if (grip.current?.id === event.pointerId) clear(event.currentTarget);
        }}
        onPointerCancel={(event) => clear(event.currentTarget)}
        onKeyDown={(event) => {
          if (
            !canSelect ||
            !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)
          )
            return;
          event.preventDefault();
          if (!event.repeat) change(event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1);
        }}
        onClick={(event) => {
          if (event.detail && ignoreClick.current) return;
          if (scanning || used !== null) toggle();
          else if (canSelect) change(1);
        }}
      />
    </div>
  );
}
