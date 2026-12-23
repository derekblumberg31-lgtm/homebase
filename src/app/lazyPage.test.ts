import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { reloadForUpdate } from './lazyPage';

const reload = vi.fn();
let online = true;

beforeEach(() => {
  const data = new Map<string, string>();
  online = true;
  reload.mockClear();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) });
  vi.stubGlobal('navigator', { get onLine() { return online; } });
  vi.stubGlobal('location', { reload });
});
afterEach(() => vi.unstubAllGlobals());

it('reloads once for a missing screen, then reports the error instead of looping', async () => {
  const gone = new Error('gone');
  void reloadForUpdate(gone, 1_000_000);
  expect(reload).toHaveBeenCalledTimes(1);
  await expect(reloadForUpdate(gone, 1_005_000)).rejects.toBe(gone);
  expect(reload).toHaveBeenCalledTimes(1);
});

it('never reloads while offline, which could lose the open app', async () => {
  online = false;
  await expect(reloadForUpdate(new Error('offline'), 1_000_000)).rejects.toThrow('offline');
  expect(reload).not.toHaveBeenCalled();
});
