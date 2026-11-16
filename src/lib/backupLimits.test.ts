import { describe, expect, it } from 'vitest';
import {
  checkBackupFiles,
  checkCloudBackupSize,
  MAX_BACKUP_FILES,
  MAX_BACKUP_FILE_BYTES,
  MAX_CLOUD_BACKUP_BYTES,
  MAX_RESTORE_FILE_BYTES,
  fileTooBigMessage,
  tooBigFileMessage,
  tooManyFilesMessage,
  unreadableFileMessage,
  cloudOverLimitMessage,
} from './backupLimits';

const MB = 1024 * 1024;

describe('backup limits', () => {
  it('keeps the cloud limit at the server limit', () => {
    expect(MAX_CLOUD_BACKUP_BYTES).toBe(50 * MB);
  });
  it('sets restore limits above anything the app can save', () => {
    expect(MAX_RESTORE_FILE_BYTES).toBe(1024 * MB);
    expect(MAX_BACKUP_FILES).toBe(5000);
    // The app refuses attachments over 15 MB; the restore limit must stay well above that.
    expect(MAX_BACKUP_FILE_BYTES).toBeGreaterThanOrEqual(3 * 15 * MB);
  });
  it('allows a big but real cloud copy and flags an oversized one as over the limit', () => {
    expect(checkCloudBackupSize(49 * MB)).toBeNull();
    expect(checkCloudBackupSize(51 * MB)).toBe(cloudOverLimitMessage);
    expect(cloudOverLimitMessage).not.toMatch(/damaged/i);
  });
  it('refuses too many attachments, and allows exactly the limit', () => {
    expect(checkBackupFiles({ files: new Array(MAX_BACKUP_FILES).fill({ base64: '' }) })).toBeNull();
    expect(checkBackupFiles({ files: new Array(MAX_BACKUP_FILES + 1).fill({ base64: '' }) })).toBe(tooManyFilesMessage);
  });
  it('accepts 8 attachments of 10 MB (a real home that used to be refused)', () => {
    const base64 = 'A'.repeat(Math.ceil((10 * MB * 4) / 3));
    expect(checkBackupFiles({ files: new Array(8).fill({ base64 }) })).toBeNull();
  });
  it('refuses one huge attachment before it is decoded', () => {
    expect(checkBackupFiles({ files: [{ base64: 'A'.repeat(Math.ceil((MAX_BACKUP_FILE_BYTES / 3) * 4) + 8) }] })).toBe(fileTooBigMessage);
    expect(checkBackupFiles({ files: [{ base64: 'A'.repeat(1000) }] })).toBeNull();
  });
  it('leaves a backup with no file list to the usual checks', () => {
    expect(checkBackupFiles({})).toBeNull();
    expect(checkBackupFiles({ files: 'x' })).toBeNull();
  });
  it('only names remedies that exist', () => {
    for (const message of [tooBigFileMessage(), unreadableFileMessage, tooManyFilesMessage, fileTooBigMessage, cloudOverLimitMessage]) {
      expect(message).not.toMatch(/on a computer|smaller one|without the largest/i);
    }
  });
});
