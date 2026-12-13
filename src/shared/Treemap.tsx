import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  forwardRef,
  useImperativeHandle,
} from 'react';
import { createPortal } from 'react-dom';
import type { Entry, MapNode } from './types';
import { bytes } from './api';

const commonColors: Record<string, string> = {
  '.mp4': '#8fc1ef',
  '.mov': '#86cfce',
  '.jpg': '#c0b5ec',
  '.png': '#eab6c4',
  '.zip': '#efbd99',
  '.7z': '#e8c5a4',
  '.txt': '#9ed7c1',
  '.pdf': '#a7b9ed',
  '.exe': '#b7d7ab',
  '.bin': '#b4c8de',
};
export function extensionColor(extension: string) {
  if (!extension) return '#b4c8de';
  const normalized = extension.toLowerCase();
  if (commonColors[normalized]) return commonColors[normalized];
  let hash = 2166136261;
  for (const character of normalized) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return `hsl(${(hash >>> 0) % 360} 35% 70%)`;
}
interface Rectangle {
  node: MapNode;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  header: number;
  expanded: boolean;
  group: Entry;
}
export interface TreemapHandle {
  png(): string | null;
}
function layout(
  nodes: MapNode[],
  x: number,
  y: number,
  width: number,
  height: number,
  metric: 'allocated' | 'size',
  depth: number,
  result: Rectangle[],
  group?: Entry,
) {
  const weighted = nodes
    .map((node) => ({
      node,
      weight: metric === 'allocated' ? node.entry.totalAllocated : node.entry.totalSize,
    }))
    .filter((item) => item.weight > 0);
  function divide(items: typeof weighted, x: number, y: number, width: number, height: number) {
    if (!items.length || width <= 0 || height <= 0) return;
    if (items.length === 1) {
      const node = items[0].node;
      const expand = node.children.length > 0 && width > 8 && height > 8;
      const header = depth === 0 && expand && width > 100 && height > 70 ? 28 : 0;
      const currentGroup = group ?? node.entry;
      result.push({
        node,
        x,
        y,
        width,
        height,
        depth,
        header,
        expanded: expand,
        group: currentGroup,
      });
      const inset = depth === 0 ? 3 : 0;
      if (expand)
        layout(
          node.children,
          x + inset,
          y + header + inset,
          Math.max(0, width - inset * 2),
          Math.max(0, height - header - inset * 2),
          metric,
          depth + 1,
          result,
          currentGroup,
        );
      return;
    }
    const total = items.reduce((sum, item) => sum + item.weight, 0);
    let sum = 0,
      split = 0;
    while (split < items.length - 1 && sum < total / 2) sum += items[split++].weight;
    const fraction = sum / total;
    if (width >= height) {
      divide(items.slice(0, split), x, y, width * fraction, height);
      divide(items.slice(split), x + width * fraction, y, width * (1 - fraction), height);
    } else {
      divide(items.slice(0, split), x, y, width, height * fraction);
      divide(items.slice(split), x, y + height * fraction, width, height * (1 - fraction));
    }
  }
  divide(weighted, x, y, width, height);
}

export const Treemap = forwardRef<
  TreemapHandle,
  {
    nodes: MapNode[];
    metric: 'allocated' | 'size';
    selected?: string;
    scope?: string | null;
    onSelect: (entry: Entry) => void;
    onOpen: (entry: Entry) => void;
    theme: string;
  }
>(function Treemap({ nodes, metric, selected, scope, onSelect, onOpen, theme }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const rectangles = useRef<Rectangle[]>([]);
  const [size, setSize] = useState({ width: 600, height: 300 });
  const tooltip = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hover, setHover] = useState<{ rectangle: Rectangle; x: number; y: number } | null>(null);
  const hideHover = useCallback(() => {
    if (hoverTimer.current !== null) clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
    setHover(null);
  }, []);
  useEffect(hideHover, [hideHover, nodes, metric, selected, size, theme]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hideHover();
    };
    window.addEventListener('blur', hideHover);
    window.addEventListener('resize', hideHover);
    window.addEventListener('scroll', hideHover, true);
    window.addEventListener('keydown', escape);
    document.addEventListener('visibilitychange', hideHover);
    return () => {
      window.removeEventListener('blur', hideHover);
      window.removeEventListener('resize', hideHover);
      window.removeEventListener('scroll', hideHover, true);
      window.removeEventListener('keydown', escape);
      document.removeEventListener('visibilitychange', hideHover);
      if (hoverTimer.current !== null) clearTimeout(hoverTimer.current);
    };
  }, [hideHover]);
  useLayoutEffect(() => {
    const element = tooltip.current;
    if (!hover || !element) return;
    const bounds = element.getBoundingClientRect();
    const margin = 8,
      gap = 16;
    const left =
      hover.x + gap + bounds.width <= window.innerWidth - margin
        ? hover.x + gap
        : hover.x - gap - bounds.width;
    const top =
      hover.y + gap + bounds.height <= window.innerHeight - margin
        ? hover.y + gap
        : hover.y - gap - bounds.height;
    element.style.left = `${Math.max(margin, Math.min(left, window.innerWidth - bounds.width - margin))}px`;
    element.style.top = `${Math.max(margin, Math.min(top, window.innerHeight - bounds.height - margin))}px`;
    element.style.visibility = 'visible';
  }, [hover]);
  useImperativeHandle(
    ref,
    () => ({ png: () => canvas.current?.toDataURL('image/png') ?? null }),
    [],
  );
  useEffect(() => {
    const observer = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect;
      setSize({ width, height });
    });
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const element = canvas.current;
      const context = element?.getContext('2d');
      if (!element || !context || size.width < 1 || size.height < 1) return;
      const scale = window.devicePixelRatio || 1;
      element.width = Math.round(size.width * scale);
      element.height = Math.round(size.height * scale);
      context.scale(scale, scale);
      const colors = getComputedStyle(document.documentElement);
      const background =
        colors.getPropertyValue('--workspace').trim() || (theme === 'dark' ? '#101926' : '#f6f9fd');
      const foreground =
        colors.getPropertyValue('--text').trim() || (theme === 'dark' ? '#eaf2ff' : '#162c45');
      context.fillStyle = background;
      context.fillRect(0, 0, size.width, size.height);
      const result: Rectangle[] = [];
      const groups =
        !scope && nodes.length === 1 && nodes[0].children.length ? nodes[0].children : nodes;
      layout(groups, 0, 0, size.width, size.height, metric, 0, result);
      rectangles.current = result;
      for (const rectangle of result) {
        const { x, y, width, height, node, header, expanded } = rectangle;
        const entry = node.entry;
        const directory = entry.file.directory;
        const aggregate = !entry.file.path || (directory && !expanded);
        context.fillStyle = expanded
          ? background
          : aggregate
            ? theme === 'dark'
              ? '#606971'
              : '#b4c8de'
            : extensionColor(entry.file.extension);
        const gap = width >= 3 && height >= 3 ? 0.5 : 0;
        context.fillRect(x + gap, y + gap, width - gap * 2, height - gap * 2);
        if (aggregate && width > 8 && height > 8) {
          context.save();
          context.beginPath();
          context.rect(x + gap, y + gap, width - gap * 2, height - gap * 2);
          context.clip();
          context.strokeStyle = theme === 'dark' ? '#78838c' : '#dce1e5';
          context.lineWidth = 1;
          context.beginPath();
          for (let at = -height; at < width; at += 9) {
            context.moveTo(x + at, y);
            context.lineTo(x + at + height, y + height);
          }
          context.stroke();
          context.restore();
        }
        if (width > 65 && (header > 0 || (!expanded && height > 28))) {
          context.save();
          context.beginPath();
          context.rect(x + 6, y + 2, width - 12, header || height - 4);
          context.clip();
          context.fillStyle = expanded
            ? foreground
            : aggregate && theme === 'dark'
              ? '#ffffff'
              : '#122942';
          context.font = '12px "Segoe UI", "Microsoft YaHei UI", sans-serif';
          const text =
            entry.file.name +
            (header
              ? ` (${bytes(metric === 'allocated' ? entry.totalAllocated : entry.totalSize)})`
              : '');
          let label = text;
          while (label.length > 1 && context.measureText(label).width > width - 16)
            label = label.slice(0, -1);
          if (label !== text) label = label.slice(0, -1) + '…';
          context.fillText(label, x + 7, y + (header ? 19 : 20));
          if (!header && height > 49)
            context.fillText(
              bytes(metric === 'allocated' ? entry.totalAllocated : entry.totalSize),
              x + 7,
              y + 39,
            );
          context.restore();
        }
      }
      const selectedRect =
        result.find((rectangle) => rectangle.node.entry.file.path === selected) ??
        [...result]
          .reverse()
          .find(
            (rectangle) =>
              rectangle.node.entry.file.directory &&
              selected?.startsWith(rectangle.node.entry.file.path.replace(/\\$/, '') + '\\'),
          );
      if (selectedRect) {
        context.strokeStyle = theme === 'dark' ? '#ffffff' : '#103f81';
        context.lineWidth = 2;
        context.strokeRect(
          selectedRect.x + 1,
          selectedRect.y + 1,
          selectedRect.width - 2,
          selectedRect.height - 2,
        );
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [nodes, metric, selected, scope, size, theme]);
  function hit(x: number, y: number) {
    for (let index = rectangles.current.length - 1; index >= 0; index--) {
      const rectangle = rectangles.current[index];
      if (
        x >= rectangle.x &&
        y >= rectangle.y &&
        x < rectangle.x + rectangle.width &&
        y < rectangle.y + rectangle.height
      )
        return rectangle;
    }
    return null;
  }
  return (
    <div className="treemap" ref={container}>
      <canvas
        ref={canvas}
        role="img"
        aria-label="磁盘占用树图，双击进入目录，方向键选择项目，Enter 打开目录"
        tabIndex={0}
        onMouseMove={(event) => {
          hideHover();
          if (event.buttons) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          const rectangle = hit(event.clientX - bounds.left, event.clientY - bounds.top);
          if (!rectangle) return;
          const x = event.clientX,
            y = event.clientY;
          hoverTimer.current = setTimeout(() => {
            hoverTimer.current = null;
            setHover({ rectangle, x, y });
          }, 350);
        }}
        onMouseLeave={hideHover}
        onMouseDown={hideHover}
        onBlur={hideHover}
        onClick={(event) => {
          hideHover();
          const bounds = event.currentTarget.getBoundingClientRect();
          const rectangle = hit(event.clientX - bounds.left, event.clientY - bounds.top);
          if (rectangle) onSelect(rectangle.node.entry);
        }}
        onDoubleClick={(event) => {
          hideHover();
          const bounds = event.currentTarget.getBoundingClientRect();
          const rectangle = hit(event.clientX - bounds.left, event.clientY - bounds.top);
          if (rectangle)
            onOpen(rectangle.group.file.directory ? rectangle.group : rectangle.node.entry);
        }}
        onKeyDown={(event) => {
          hideHover();
          const choices = rectangles.current.filter((rectangle) => rectangle.node.entry.file.path);
          const index = Math.max(
            0,
            choices.findIndex((rectangle) => rectangle.node.entry.file.path === selected),
          );
          if (event.key === 'Enter' && choices[index]) onOpen(choices[index].node.entry);
          if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) {
            event.preventDefault();
            const step = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1;
            const choice = choices[Math.max(0, Math.min(choices.length - 1, index + step))];
            if (choice) onSelect(choice.node.entry);
          }
        }}
      />
      {hover &&
        createPortal(
          <div className="map-tooltip" role="tooltip" ref={tooltip}>
            <strong>{hover.rectangle.node.entry.file.name}</strong>
            <span>
              {bytes(
                metric === 'allocated'
                  ? hover.rectangle.node.entry.totalAllocated
                  : hover.rectangle.node.entry.totalSize,
              )}
            </span>
            {hover.rectangle.node.entry.file.path && (
              <span className="path">{hover.rectangle.node.entry.file.path}</span>
            )}
          </div>,
          document.body,
        )}
      {nodes.length === 0 && <div className="map-empty">此范围没有可显示的占用</div>}
    </div>
  );
});
