import { describe, expect, it, vi } from 'vitest';
import { baseType, isInlineImageType, isOpenableType, openStoredFile, planOpen, safeFileName, type OpenDeps } from './safeFile';

const file = (type: string, name = 'warranty.pdf') => ({ name, data: new Blob(['<script>alert(1)</script>'], { type }) });
const deps = (): OpenDeps & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    createUrl: vi.fn(() => 'blob:x'),
    revokeUrl: vi.fn(() => void calls.push('revoke')),
    openTab: vi.fn(() => void calls.push('open')),
    download: vi.fn((_u, n) => void calls.push(`download:${n}`)),
    later: (fn) => fn(),
  };
};

describe('baseType', () => {
  it('drops parameters, spaces and case', () => {
    expect(baseType('Text/HTML; charset=utf-8')).toBe('text/html');
    expect(baseType('  IMAGE/PNG ')).toBe('image/png');
    expect(baseType('')).toBe('');
    expect(baseType(undefined)).toBe('');
  });
});

describe('what may be opened', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'application/pdf', 'Application/PDF; x=y', 'IMAGE/JPEG'])('opens %s', (t) => {
    expect(isOpenableType(t)).toBe(true);
  });
  it.each(['text/html', 'Text/HTML; charset=utf-8', 'image/svg+xml', 'IMAGE/SVG+XML;charset=x', 'application/xhtml+xml', 'text/xml', 'application/xml', 'text/javascript', 'text/plain', 'application/octet-stream', 'image/', 'image/png/x', ''])('does not open %j', (t) => {
    expect(isOpenableType(t)).toBe(false);
  });
  it('shows only raster pictures inline, never SVG or PDF', () => {
    expect(isInlineImageType('image/png')).toBe(true);
    expect(isInlineImageType('image/svg+xml')).toBe(false);
    expect(isInlineImageType('application/pdf')).toBe(false);
    expect(isInlineImageType('')).toBe(false);
  });
});

describe('planOpen', () => {
  it('re-wraps an allowed file with its clean type', () => {
    const plan = planOpen(file('Application/PDF; charset=x'));
    expect(plan.mode).toBe('open');
    expect(plan.blob.type).toBe('application/pdf');
  });
  it.each(['text/html', 'Text/HTML; charset=utf-8', 'image/svg+xml', ''])('turns %j into an octet-stream download', (t) => {
    const plan = planOpen(file(t));
    expect(plan.mode).toBe('download');
    expect(plan.blob.type).toBe('application/octet-stream');
  });
});

describe('openStoredFile', () => {
  it('opens a PDF in a tab and never downloads it', () => {
    const d = deps();
    expect(openStoredFile(file('application/pdf'), d)).toBe('open');
    expect(d.openTab).toHaveBeenCalledOnce();
    expect(d.download).not.toHaveBeenCalled();
  });
  it.each(['text/html', 'Text/HTML; charset=utf-8', 'image/svg+xml', ''])('downloads %j and never navigates to it', (t) => {
    const d = deps();
    expect(openStoredFile(file(t, 'a/b\\evil.html'), d)).toBe('download');
    expect(d.openTab).not.toHaveBeenCalled();
    expect(d.download).toHaveBeenCalledWith('blob:x', 'a_b_evil.html');
    expect(d.createUrl).toHaveBeenCalledWith(expect.objectContaining({ type: 'application/octet-stream' }));
  });
});

describe('safeFileName', () => {
  it('removes path pieces and never returns empty', () => {
    expect(safeFileName('../../x.html')).toBe('_.._x.html');
    expect(safeFileName('')).toBe('file');
    expect(safeFileName('...')).toBe('file');
    expect(safeFileName('a\r\nb.txt')).toBe('a__b.txt');
  });
});
