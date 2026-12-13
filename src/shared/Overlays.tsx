import { useEffect, useId, useRef, type ReactNode } from 'react';
import { ChevronDown, Info } from 'lucide-react';

function place(anchor: HTMLElement, popup: HTMLElement) {
  const a = anchor.getBoundingClientRect();
  const p = popup.getBoundingClientRect();
  popup.style.left = `${Math.max(8, Math.min(a.left, innerWidth - p.width - 8))}px`;
  popup.style.top = `${Math.max(8, a.bottom + p.height + 4 < innerHeight ? a.bottom + 4 : a.top - p.height - 4)}px`;
}

export function ActionMenu({
  label = '更多',
  items,
}: {
  label?: string;
  items: {
    label: string;
    icon?: ReactNode;
    disabled?: boolean;
    danger?: boolean;
    onSelect: () => void;
  }[];
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = () => popup.current?.hidePopover();
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, []);
  return (
    <>
      <button type="button" ref={trigger} popoverTarget={id} aria-haspopup="menu">
        {label}
        <ChevronDown size={14} />
      </button>
      <div
        id={id}
        ref={popup}
        popover="auto"
        className="action-menu"
        role="menu"
        aria-label={label}
        onToggle={(event) => {
          if (
            (event.nativeEvent as ToggleEvent).newState === 'open' &&
            trigger.current &&
            popup.current
          ) {
            place(trigger.current, popup.current);
            popup.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
          }
        }}
        onKeyDown={(event) => {
          const buttons = Array.from(
            event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
          );
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
          if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
            event.preventDefault();
            const next =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? buttons.length - 1
                  : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) %
                    buttons.length;
            buttons[next]?.focus();
          }
        }}
      >
        {items.map((item) => (
          <button
            type="button"
            role="menuitem"
            key={item.label}
            disabled={item.disabled}
            className={item.danger ? 'danger-text' : ''}
            onClick={() => {
              popup.current?.hidePopover();
              trigger.current?.focus();
              item.onSelect();
            }}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}

export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const show = () => {
    if (!popup.current || !trigger.current) return;
    popup.current.showPopover();
    place(trigger.current, popup.current);
  };
  const hide = () => popup.current?.hidePopover();
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    window.addEventListener('blur', hide);
    window.addEventListener('resize', hide);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('blur', hide);
      window.removeEventListener('resize', hide);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('keydown', escape);
    };
  }, []);
  return (
    <>
      <button
        type="button"
        className="info-trigger"
        ref={trigger}
        aria-label={label}
        aria-describedby={id}
        onMouseEnter={show}
        onMouseLeave={() => {
          if (!trigger.current?.matches(':focus-visible')) hide();
        }}
        onFocus={show}
        onBlur={hide}
        onClick={show}
      >
        <Info size={16} />
      </button>
      <div id={id} ref={popup} popover="manual" role="tooltip" className="info-tooltip">
        {children}
      </div>
    </>
  );
}
