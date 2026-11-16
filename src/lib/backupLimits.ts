/**
 * Size limits applied before a backup is read into memory and decoded, for a restored file and for the cloud copy.
 * A hostile or corrupt file could otherwise hold millions of tiny attachments or gigabytes of text and freeze the tab.
 * They sit at the callers (restore and cloud pull), not in the data layer.
 */

const MB = 1024 * 1024;

/**
 * "Save a backup" has no size or file-count limit, so these restore limits must stay well above anything the app can produce:
 * a backup the app made must never be refused. They only stop a hostile or corrupt file from freezing the tab.
 * A backup file chosen on this device. Attachments are base64 inside the file (a third bigger), so 1 GB is far past any real home.
 */
export const MAX_RESTORE_FILE_BYTES = 1024 * MB;
/** The cloud keeps a backup to 50 MB (the server rejects more), so a cloud copy is never legitimately larger. */
export const MAX_CLOUD_BACKUP_BYTES = 50 * MB;
/** Attached files in one backup. Years of receipts stay inside this. */
export const MAX_BACKUP_FILES = 5000;
/** One attached file once decoded. Homebase refuses files over 15 MB when they are attached (records and shut-off photos); this leaves wide room for older or imported data. */
export const MAX_BACKUP_FILE_BYTES = 50 * MB;

const mb = (bytes: number) => `${Math.round(bytes / MB)} MB`;

export const tooBigFileMessage = (limit = MAX_RESTORE_FILE_BYTES) => `That file is too big to be a Homebase backup (over ${mb(limit)}), so nothing was changed. Check that you chose the .json file saved from Settings.`;
export const unreadableFileMessage = 'That file is too big for this device to open, so nothing was changed. Check that you chose the .json file saved from Settings.';
export const tooManyFilesMessage = `That backup has more than ${MAX_BACKUP_FILES} attached files, which is more than Homebase restores at once. Nothing was changed. Check that you chose the .json file saved from Settings.`;
export const fileTooBigMessage = `One attached file in that backup is over ${mb(MAX_BACKUP_FILE_BYTES)}, which is more than Homebase keeps. Nothing was changed. Check that you chose the .json file saved from Settings.`;
/** For a cloud copy over a limit. The copy is not damaged, so it has its own wording. */
export const cloudOverLimitMessage = `The cloud copy is larger than this device can bring over (limit ${mb(MAX_CLOUD_BACKUP_BYTES)}), so nothing was changed. Your home is still safe on the device that saved it.`;

/** Plain-English reason a cloud copy of this size is over the limit, or null. `length` counts characters, which is never more than its bytes, so this only ever under-counts. */
export function checkCloudBackupSize(length: number): string | null {
  return length > MAX_CLOUD_BACKUP_BYTES ? cloudOverLimitMessage : null;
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
