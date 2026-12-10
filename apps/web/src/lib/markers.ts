export interface Box { x: number; y: number; w: number; h: number }

export interface MarkerGroup<T> {
  box: Box;
  /** 1-based numbers of the checks drawn in this box, in list order. */
  numbers: number[];
  items: T[];
}

const key = (b: Box) => `${b.x}|${b.y}|${b.w}|${b.h}`;

/** One box per distinct element, so checks citing the same element don't stack badges on top of each other. */
export function groupMarkers<T extends { box: Box | null }>(items: T[]): MarkerGroup<T>[] {
  const groups = new Map<string, MarkerGroup<T>>();
  items.forEach((item, i) => {
    if (!item.box) return;
    const k = key(item.box);
    const g = groups.get(k) ?? { box: item.box, numbers: [], items: [] };
    g.numbers.push(i + 1);
    g.items.push(item);
    groups.set(k, g);
  });
  return [...groups.values()];
}

/** "3", "1, 2" or "1–3" for consecutive runs. */
export function badgeLabel(numbers: number[]): string {
  if (numbers.length > 2 && numbers.every((n, i) => i === 0 || n === numbers[i - 1]! + 1)) {
    return `${numbers[0]}–${numbers[numbers.length - 1]}`;
  }
  return numbers.join(', ');
}
