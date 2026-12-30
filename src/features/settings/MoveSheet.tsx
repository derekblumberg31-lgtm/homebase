import { deviceLabel, readDeviceEnv } from '../../lib/dataSafety';
import { MOVED_TO } from '../../lib/moved';
import { Sheet } from '../../ui/overlays';
import { useSaveBackup } from './useSaveBackup';

/** How to move a home out of an app added from the old address. Its storage is its own, so the home goes as a backup file. */
export function MoveSheet({ onClose }: { onClose: () => void }) {
  const { save, busy, dialog } = useSaveBackup();
  const mac = deviceLabel(readDeviceEnv()) === 'Mac';
  const url = new URL(MOVED_TO, location.href);
  return (
    <>
      <Sheet title="Move to the new app" onClose={onClose}>
        <p className="muted">Homebase is now Domora, at a new address. This old app keeps working, but only the new one gets new features.</p>
        <ol className="guide-steps">
          <li>Save a backup with the button below.</li>
          <li>
            In Safari, open{' '}
            <a href={url.href} target="_blank" rel="noopener">
              {url.host + url.pathname}
            </a>
          </li>
          <li>{mac ? 'Choose File, then Add to Dock.' : 'Tap Share, then Add to Home Screen.'}</li>
          <li>Open the new app, choose Restore your backup and pick the file.</li>
          <li>When you see your home there, remove this old app. Not before: what’s saved here can go with it.</li>
        </ol>
        <div className="button-stack">
          <button type="button" className="button is-primary is-block" aria-disabled={busy || undefined} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save a backup'}
          </button>
        </div>
      </Sheet>
      {dialog}
    </>
  );
}
