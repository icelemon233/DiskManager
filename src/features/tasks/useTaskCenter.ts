import { useEffect, useMemo, useRef, useState } from 'react';
import type { Job } from '../../shared/types';
import { groupTasks, taskPriority } from './model';

export function useTaskCenter(jobs: Job[], ready: boolean) {
  const flows = useMemo(() => groupTasks(jobs), [jobs]);
  const seen = useRef(new Map<string, string>());
  const initialized = useRef(false);
  const [completedAt, setCompletedAt] = useState<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ready) return;
    const first = !initialized.current;
    initialized.current = true;
    const arrivals: Record<string, number> = {};
    const currentTime = Date.now();
    for (const flow of flows) {
      const previous = seen.current.get(flow.id);
      const state = flow.active ? 'active' : flow.state;
      if (
        !first &&
        !flow.active &&
        ['complete', 'cancelled'].includes(flow.state) &&
        previous !== state
      )
        arrivals[flow.id] = currentTime;
      seen.current.set(flow.id, state);
    }
    setCompletedAt((previous) => {
      const next: Record<string, number> = {};
      for (const flow of flows)
        if (!flow.active && previous[flow.id]) next[flow.id] = previous[flow.id];
      return { ...next, ...arrivals };
    });
    setNow(currentTime);
  }, [flows, ready]);
  useEffect(() => {
    const expiry = Math.min(
      ...Object.values(completedAt)
        .map((at) => at + 4000)
        .filter((at) => at > now),
    );
    if (!Number.isFinite(expiry)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, expiry - Date.now()) + 10);
    return () => clearTimeout(timer);
  }, [completedAt, now]);
  const sorted = [...flows].sort(
    (a, b) => taskPriority(a) - taskPriority(b) || b.root.started - a.root.started,
  );
  const suggested =
    sorted.find((flow) => flow.unread.length || flow.active) ??
    flows
      .filter((flow) => (completedAt[flow.id] ?? 0) + 4000 > now)
      .sort((a, b) => (completedAt[b.id] ?? 0) - (completedAt[a.id] ?? 0))[0] ??
    null;
  return {
    flows,
    sorted,
    suggested,
    activeCount: flows.filter((flow) => flow.active).length,
    unreadCount: flows.filter((flow) => flow.unread.length).length,
  };
}
