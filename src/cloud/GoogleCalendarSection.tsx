import { useEffect, useState } from 'react';
import { useStore } from '../data/DataProvider';
import { readDeviceEnv } from '../lib/dataSafety';
import { formatRelativeTime } from '../lib/dates';
import { Group, Row, Section } from '../ui/layout';
import { Confirm, useToast } from '../ui/overlays';
import { useCloud } from './cloudContext';
import { connectGoogle, disconnectGoogle, finishConnect, GOOGLE_CALENDAR, syncGoogle, useGoogleCalendar } from './googleCalendar';
import { googleAvailable } from './platform';

/** Connects Google Calendar both ways. Nothing shows unless the build offers it. */
export function GoogleCalendarSection() {
  const cloud = useCloud();
  const store = useStore();
  const toast = useToast();
  const google = useGoogleCalendar();
  const [confirm, setConfirm] = useState(false);
  const userId = cloud?.user?.id;

  useEffect(() => {
    if (!GOOGLE_CALENDAR || !userId) return;
    finishConnect()
      .then((result) => {
        if (result === 'connected') toast('Google Calendar connected');
        if (result === 'cancelled') toast('Google Calendar wasn’t connected.', { tone: 'error' });
        return syncGoogle(store);
      })
      .catch(() => toast('Google Calendar didn’t connect. Try again.', { tone: 'error' }));
  }, [userId, store, toast]);

  if (!GOOGLE_CALENDAR || !cloud) return null;

  async function disconnect() {
    setConfirm(false);
    try {
      await disconnectGoogle();
      toast('Google Calendar disconnected');
    } catch {
      toast('That didn’t finish. Try again.', { tone: 'error' });
    }
  }

  const connect = (label: string) =>
    googleAvailable(readDeviceEnv()) ? (
      <button type="button" className="button is-secondary is-block" onClick={connectGoogle}>
        {label}
      </button>
    ) : (
      <p className="section-foot">To connect Google Calendar, open Homebase in Safari.</p>
    );

  return (
    <Section title="Google Calendar, both ways" id="google">
      {!cloud.user ? (
        <Group>
          <Row title="Sign in to connect Google Calendar" to="/settings#account" chevron />
        </Group>
      ) : google.phase === 'on' ? (
        <>
          <Group>
            <Row title="Connected" sub={google.busy ? 'Syncing…' : google.failed ? 'The last sync didn’t finish. Homebase will try again.' : google.syncedAt ? `Synced ${formatRelativeTime(google.syncedAt).toLowerCase()}` : 'Not synced yet'} wrap />
          </Group>
          <div className="button-stack">
            <button type="button" className="button is-secondary is-block" aria-disabled={google.busy || undefined} aria-busy={google.busy || undefined} onClick={() => !google.busy && void syncGoogle(store)}>
              Sync now
            </button>
            <button type="button" className="button is-quiet is-block" onClick={() => setConfirm(true)}>
              Disconnect
            </button>
          </div>
        </>
      ) : google.phase === 'reconnect' ? (
        <>
          <p className="section-foot">Google stopped sharing the Homebase calendar, or it was deleted there. Connect again to carry on.</p>
          {connect('Connect again')}
        </>
      ) : google.phase === 'off' ? (
        connect('Connect Google Calendar')
      ) : google.failed ? (
        <>
          <p className="section-foot">Homebase couldn’t check your Google Calendar connection.</p>
          <button type="button" className="button is-secondary is-block" onClick={() => void syncGoogle(store)}>
            Try again
          </button>
        </>
      ) : (
        <p className="section-foot" role="status">
          Checking your connection…
        </p>
      )}
      <p className="section-foot">
        Homebase adds its own calendar to your Google account and can’t see your other calendars. Move or rename a job in either place and it changes in both. An event you add to the Homebase calendar becomes a job. Deleting one there
        leaves the job in Homebase. Changes sync while Homebase is open.
      </p>
      {confirm && (
        <Confirm title="Disconnect Google Calendar?" message="Your jobs stay in Homebase. The Homebase calendar stays in Google, but stops updating." confirmLabel="Disconnect" onCancel={() => setConfirm(false)} onConfirm={() => void disconnect()} />
      )}
    </Section>
  );
}
