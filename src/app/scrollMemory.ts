/** Where each visited screen was scrolled to, by history entry, so Back returns to the same place in a list. */
const positions = new Map<string, number>();
const LIMIT = 100;

export function rememberScroll(key: string, y: number): void {
  positions.delete(key);
  positions.set(key, Math.max(0, Math.round(y)));
  if (positions.size > LIMIT) positions.delete(positions.keys().next().value as string);
}

export function recallScroll(key: string): number {
  return positions.get(key) ?? 0;
}

/** Tapping the tab you are already on scrolls its screen to the top; anywhere deeper the tab goes to its root. */
export function tabTapAction(pathname: string, tabPath: string): 'scroll-top' | 'go-root' {
  return pathname === tabPath ? 'scroll-top' : 'go-root';
}

/** The tab under a finger sliding along the bar, or null once it is clearly above the bar. */
export function tabIndexAt(x: number, y: number, bar: { left: number; top: number; width: number }, count: number): number | null {
  if (y < bar.top - 40) return null;
  return Math.min(count - 1, Math.max(0, Math.floor(((x - bar.left) / bar.width) * count)));
}
