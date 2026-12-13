import { taskTime } from '../../shared/presentation';
import { taskTitle, type TaskFlow } from './model';

export function taskLabels(flows: TaskFlow[], compact: boolean) {
  const groups = new Map<string, TaskFlow[]>();
  const labels = new Map<string, string>();
  for (const flow of flows) {
    const title = taskTitle(flow);
    const list = groups.get(title) ?? [];
    list.push(flow);
    groups.set(title, list);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const sameDay =
      compact &&
      new Set(group.map((item) => new Date(item.root.started).toDateString())).size === 1;
    const seconds = new Map<number, number>();
    const positions = new Map<number, number>();
    const second = (value: number) => Math.floor(value / 1000);
    for (const item of group) {
      const stamp = second(item.root.started);
      seconds.set(stamp, (seconds.get(stamp) ?? 0) + 1);
    }
    for (const flow of group) {
      const ms = flow.root.started;
      const n = (positions.get(ms) ?? 0) + 1;
      positions.set(ms, n);
      const time = taskTime(ms, (seconds.get(second(ms)) ?? 0) > 1, sameDay);
      labels.set(flow.id, n > 1 ? time + ' · ' + n : time);
    }
  }
  return labels;
}
