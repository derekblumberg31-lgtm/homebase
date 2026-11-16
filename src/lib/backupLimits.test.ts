import { describe, expect, it } from 'vitest';
import { checkBackupFiles, checkBackupSize, MAX_BACKUP_FILES, MAX_BACKUP_FILE_BYTES, MAX_CLOUD_BACKUP_BYTES, MAX_RESTORE_FILE_BYTES } from './backupLimits';

describe('backup limits', () => {
  it('keeps the cloud limit at the server limit and the local one no smaller', () => {
    expect(MAX_CLOUD_BACKUP_BYTES).toBe(50 * 1024 * 1024);
    expect(MAX_RESTORE_FILE_BYTES).toBeGreaterThanOrEqual(MAX_CLOUD_BACKUP_BYTES);
  });
  it('allows a big but real home and refuses an oversized text', () => {
    expect(checkBackupSize(49 * 1024 * 1024, MAX_CLOUD_BACKUP_BYTES)).toBeNull();
    expect(checkBackupSize(51 * 1024 * 1024, MAX_CLOUD_BACKUP_BYTES)).toMatch(/too big/);
  });
  it('refuses too many attachments', () => {
    expect(checkBackupFiles({ files: new Array(MAX_BACKUP_FILES).fill({ base64: '' }) })).toBeNull();
    expect(checkBackupFiles({ files: new Array(MAX_BACKUP_FILES + 1).fill({ base64: '' }) })).toMatch(/more than/);
  });
  it('refuses one huge attachment before it is decoded', () => {
    expect(checkBackupFiles({ files: [{ base64: 'A'.repeat(Math.ceil((MAX_BACKUP_FILE_BYTES / 3) * 4) + 8) }] })).toMatch(/over 20 MB/);
    expect(checkBackupFiles({ files: [{ base64: 'A'.repeat(1000) }] })).toBeNull();
  });
  it('leaves a backup with no file list to the usual checks', () => {
    expect(checkBackupFiles({})).toBeNull();
    expect(checkBackupFiles({ files: 'x' })).toBeNull();
  });
});
