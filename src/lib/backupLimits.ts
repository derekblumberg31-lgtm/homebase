/**
 * Size limits applied before a backup is read into memory and decoded, for a restored file and for the cloud copy.
 * A hostile or corrupt file could otherwise hold millions of tiny attachments or gigabytes of text and freeze the tab.
 * They sit at the callers (restore and cloud pull), not in the data layer.
 */

const MB = 1024 * 1024;

/** A backup file chosen on this device. A home with a few hundred photos (each shrunk to under 15 MB before saving) fits well inside. */
export const MAX_RESTORE_FILE_BYTES = 100 * MB;
/** The cloud keeps a backup to 50 MB (the server rejects more), so a cloud copy is never legitimately larger. */
export const MAX_CLOUD_BACKUP_BYTES = 50 * MB;
/** Attached files in one backup. */
export const MAX_BACKUP_FILES = 500;
/** One attached file once decoded. Homebase refuses files over 15 MB when they are attached; this leaves a little room. */
export const MAX_BACKUP_FILE_BYTES = 20 * MB;

const mb = (bytes: number) => `${Math.round(bytes / MB)} MB`;

export const tooBigFileMessage = (limit = MAX_RESTORE_FILE_BYTES) => `That backup is too big to restore (over ${mb(limit)}). Nothing was changed. If it is a real Homebase backup, restore it on a computer, or save a smaller one without the largest photos.`;
export const tooManyFilesMessage = `That backup has more than ${MAX_BACKUP_FILES} attached files, which is more than Homebase restores at once. Nothing was changed.`;
export const fileTooBigMessage = `One attached file in that backup is over ${mb(MAX_BACKUP_FILE_BYTES)}, which is more than Homebase keeps. Nothing was changed.`;

/** Plain-English reason a text of this length is too large, or null. `length` counts characters, which is never more than its bytes, so this only ever under-counts. */
export function checkBackupSize(length: number, limit: number): string | null {
  return length > limit ? tooBigFileMessage(limit) : null;
}

/** Checks a parsed backup's attachment list before any of it is decoded. Returns a message to show, or null when it is within limits. */
export function checkBackupFiles(parsed: Record<string, unknown>): string | null {
  const files = parsed.files;
  if (!Array.isArray(files)) return null;
  if (files.length > MAX_BACKUP_FILES) return tooManyFilesMessage;
  for (const file of files) {
    const base64 = file && typeof file === 'object' ? (file as Record<string, unknown>).base64 : undefined;
    // Four base64 characters hold three bytes.
    if (typeof base64 === 'string' && (base64.length / 4) * 3 > MAX_BACKUP_FILE_BYTES) return fileTooBigMessage;
  }
  return null;
}
