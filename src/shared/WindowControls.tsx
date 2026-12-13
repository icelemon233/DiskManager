import type { CSSProperties } from 'react';
import shell from '../../desktop/window-shell.json';

type WindowAction = 'minimize' | 'maximize' | 'close';
type Glyph = WindowAction | 'restore';

function WindowGlyph({ kind }: { kind: Glyph }) {
  return (
    <svg
      className="window-glyph"
      viewBox="0 0 10 10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="butt"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
    >
      {kind === 'minimize' && <path d="M0 5.5H10" />}
      {kind === 'maximize' && <rect x="0.5" y="0.5" width="9" height="9" />}
      {kind === 'restore' && (
        <>
          <path d="M2.5 2.5V0.5H9.5V7.5H7.5" />
          <rect x="0.5" y="2.5" width="7" height="7" />
        </>
      )}
      {kind === 'close' && <path d="M0.5 0.5L9.5 9.5M9.5 0.5L0.5 9.5" />}
    </svg>
  );
}

export function WindowControls({
  maximized,
  hovered,
  pressed,
  onAction,
}: {
  maximized: boolean;
  hovered: number;
  pressed: number;
  onAction: (action: WindowAction) => void;
}) {
  const controls = [
    { id: 8, action: 'minimize', label: '最小化', glyph: 'minimize' },
    {
      id: 9,
      action: 'maximize',
      label: maximized ? '还原' : '最大化',
      glyph: maximized ? 'restore' : 'maximize',
    },
    { id: 20, action: 'close', label: '关闭', glyph: 'close' },
  ] as const;
  return (
    <div
      className="caption-buttons"
      style={
        {
          '--caption-button-width': `${shell.titlebar.captionButtonWidth}px`,
          '--caption-button-height': `${shell.titlebar.captionButtonHeight}px`,
          '--caption-glyph-size': `${shell.titlebar.captionGlyphSize}px`,
          '--caption-glyph-stroke': `${shell.titlebar.captionGlyphStroke}px`,
        } as CSSProperties
      }
    >
      {controls.map((control) => (
        <button
          key={control.action}
          type="button"
          tabIndex={-1}
          aria-label={control.label}
          className={`${control.action} ${hovered === control.id ? 'hovered' : ''} ${pressed === control.id && hovered === control.id ? 'pressed' : ''}`}
          onClick={() => onAction(control.action)}
        >
          <WindowGlyph kind={control.glyph} />
        </button>
      ))}
    </div>
  );
}
