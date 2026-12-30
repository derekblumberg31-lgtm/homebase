import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearFlag, clearHomeFlags, readFlag, writeFlag } from './deviceFlags';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, String(v)),
  };
}

const throwing = (): Storage => {
  const boom = () => {
    throw new Error('denied');
  };
  return { length: 0, clear: boom, getItem: boom, key: boom, removeItem: boom, setItem: boom };
};

afterEach(() => vi.unstubAllGlobals());

describe('deviceFlags with working storage', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));

  it('reads null for an unset flag, then what was written', () => {
    expect(readFlag('homebase:starter-dismissed')).toBeNull();
    expect(writeFlag('homebase:starter-dismissed', '1')).toBe(true);
    expect(readFlag('homebase:starter-dismissed')).toBe('1');
  });

  it('clears a flag', () => {
    writeFlag('homebase:install-row-dismissed', '2026-01-01T00:00:00.000Z');
    clearFlag('homebase:install-row-dismissed');
    expect(readFlag('homebase:install-row-dismissed')).toBeNull();
  });
});

describe('deviceFlags when localStorage throws', () => {
  beforeEach(() => vi.stubGlobal('localStorage', throwing()));

  it('never throws and reports nothing stored', () => {
    expect(readFlag('homebase:starter-dismissed')).toBeNull();
    expect(writeFlag('homebase:starter-dismissed', '1')).toBe(false);
    expect(() => clearFlag('homebase:starter-dismissed')).not.toThrow();
  });
});

describe('deviceFlags when localStorage is missing', () => {
  it('behaves as if nothing is stored', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(readFlag('homebase:backup-row-dismissed')).toBeNull();
    expect(writeFlag('homebase:backup-row-dismissed', 'x')).toBe(false);
  });
});

describe('clearHomeFlags', () => {
  it('removes the Home flags, keeps the browser-level install flag, and leaves other keys alone', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    writeFlag('homebase:starter-dismissed', '1');
    writeFlag('homebase:install-row-dismissed', '2026-01-01T00:00:00Z');
    writeFlag('homebase:backup-row-dismissed', '2026-01-01T00:00:00Z');
    writeFlag('homebase:alert-rows-dismissed', '["a"]');
    localStorage.setItem('homebase:theme', 'dark');
    clearHomeFlags();
    expect(readFlag('homebase:starter-dismissed')).toBeNull();
    expect(readFlag('homebase:install-row-dismissed')).toBe('2026-01-01T00:00:00Z');
    expect(readFlag('homebase:backup-row-dismissed')).toBeNull();
    expect(readFlag('homebase:alert-rows-dismissed')).toBeNull();
    expect(localStorage.getItem('homebase:theme')).toBe('dark');
  });

  it('does not throw when storage is unavailable', () => {
    vi.stubGlobal('localStorage', throwing());
    expect(() => clearHomeFlags()).not.toThrow();
  });
});
