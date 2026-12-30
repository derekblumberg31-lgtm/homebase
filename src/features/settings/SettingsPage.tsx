import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { PRODUCT } from '../../app/areas';
import { AI_ANSWERS, AI_LEFT_OUT, AI_LINE } from '../../cloud/aiAnswers';
import { GOOGLE_CALENDAR } from '../../cloud/googleCalendar';
import { AiAnswersSection } from '../../cloud/AiAnswersSection';
import { AccountSection, LastSyncedRow } from '../../cloud/AccountSection';
import { useCloud, useCloudState } from '../../cloud/cloudContext';
import { CLOUD_COPY, pick } from '../../cloud/copy';
import { useData, useStore } from '../../data/DataProvider';
import { uid } from '../../data/ids';
import type { Member, Settings, ThemePreference } from '../../data/types';
import { formatRelativeTime } from '../../lib/dates';
import { changesSince, changesText, deviceLabel, installMatters, installRowCopy, isStandalone, readDeviceEnv, storageCopy, storageCopyOptions, storageStatus } from '../../lib/dataSafety';
import { clearHomeFlags } from '../../lib/deviceFlags';
import { storagePersisted } from '../../lib/storage';
import { FormGroup, Segmented, Switch, TextField } from '../../ui/controls';
import { X } from '../../ui/Icons';
import { Group, Page, Row, Section } from '../../ui/layout';
import { Sheet, useToast } from '../../ui/overlays';
import { SaveFailed, useSave } from '../../ui/save';
import { ConfirmWithBackup } from './ConfirmWithBackup';
import { DoorPicker } from './DoorPicker';
import { ImportButton } from './ImportButton';
import { InstallSheet } from './InstallSheet';
import type { DeviceNotice } from './useDeviceNotice';
import { useSaveBackup } from './useSaveBackup';

// Remembered between visits, so the Storage row is already filled in when Settings opens again.
let lastPersisted: boolean | 'unsupported' | null = null;

/**
 * The Storage line. Every line it can become is laid in the same cell, hidden, so the row is already as
 * tall as its tallest answer on the first paint and nothing below it moves when the browser replies.
 */
function StorageLine({ persisted, installMatters: matters }: { persisted: boolean | 'unsupported' | null; installMatters: boolean }) {
  const label = deviceLabel(readDeviceEnv());
  const shown = persisted === null ? null : storageCopy(storageStatus({ persisted, installMatters: matters }), label);
  return (
    <span className="storage-line">
      {storageCopyOptions(matters, label).map((text) => (
        <span key={text} className="storage-line-option" aria-hidden={text === shown ? undefined : true} data-shown={text === shown || undefined}>
          {text}
        </span>
      ))}
    </span>
  );
}

export function SettingsPage() {
  const store = useStore();
  const data = useData();
  const toast = useToast();
  const navigate = useNavigate();
  const notice = useOutletContext<DeviceNotice | null>();
  const cloud = useCloud();
  const cloudState = useCloudState();
  const [memberSheet, setMemberSheet] = useState<Member | 'new' | null>(null);
  const [eraseOpen, setEraseOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const { save: saveBackup, busy: savingBackup, dialog: backupDialog } = useSaveBackup();
  const [persisted, setPersisted] = useState<boolean | 'unsupported' | null>(lastPersisted);
  const tabMatters = useMemo(() => installMatters(readDeviceEnv()), []);
  useEffect(() => {
    let live = true;
    void storagePersisted().then((value) => {
      lastPersisted = value;
      if (live) setPersisted(value);
    });
    return () => {
      live = false;
    };
  }, []);
  const notificationsSupported = typeof Notification !== 'undefined';
  const household = data.household;
  const lastBackupChanges = data.settings.lastBackupAt ? changesSince(data, data.settings.lastBackupAt) : 0;
  // Links like /settings#data land on that section.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 50);
  }, []);

  // Instant settings have no sheet to hold a notice, so a failed write is a toast. The control reads the stored value, so it stays put.
  async function saveSetting(patch: Partial<Settings>): Promise<boolean> {
    try {
      await store.updateSettings(patch);
      return true;
    } catch {
      toast('That setting wasn’t saved. Try again.', { tone: 'error' });
      return false;
    }
  }

  async function toggleReminders(next: boolean) {
    if (!next) {
      await saveSetting({ reminders: false });
      return;
    }
    if (!notificationsSupported) {
      toast('This browser can’t show reminders. Due jobs are still at the top of Tasks.', { tone: 'error' });
      return;
    }
    const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    if (permission === 'granted') {
      if (await saveSetting({ reminders: true })) toast('Reminders on');
    } else {
      toast('Notifications are blocked for this site. Allow them in your browser settings.', { tone: 'error' });
    }
  }

  async function share() {
    const url = new URL(import.meta.env.BASE_URL, location.href).href;
    try {
      if (navigator.share) await navigator.share({ title: PRODUCT.name, url });
      else {
        await navigator.clipboard.writeText(url);
        toast('Link copied');
      }
    } catch {
      // Closing the share sheet isn't an error.
    }
  }

  return (
    <Page title="Settings">
      {notice && (
        <Section title="Needs a look">
          <Group>
            <div className="row-wrap notice-row">
              <Row
                title={notice.title}
                sub={notice.detail}
                wrap
                onClick={() => (notice.kind === 'install' ? setInstallOpen(true) : void saveBackup())}
              />
              <button
                type="button"
                className="icon-button"
                aria-label={`Hide: ${notice.title}`}
                onClick={() => {
                  notice.hide();
                  // The button has gone with its row.
                  document.getElementById('main')?.focus({ preventScroll: true });
                  toast(`Hidden. It’s still under ${notice.kind === 'install' ? 'App' : 'Your data and privacy'}.`, { action: { label: 'Undo', run: notice.show } });
                }}
              >
                <X size={16} />
              </button>
            </div>
          </Group>
        </Section>
      )}

      <AccountSection />

      <Section
        title="Household"
        foot={pick(
          cloudState,
          'Everyone here shares this device. To move to a new one, save a backup and restore it there.',
          CLOUD_COPY.householdFoot['signed-out'],
          CLOUD_COPY.householdFoot['signed-in'],
        )}
      >
        <Group>
          <Row title={data.property?.nickname ?? 'My home'} sub={data.property?.address ?? 'Address, type, year built'} to="/property/details" />
          {household?.members.map((member) => (
            <Row key={member.id} title={member.name} sub={member.role === 'owner' ? 'You' : 'Household member'} onClick={() => setMemberSheet(member)} chevron />
          ))}
          <Row title="Add someone" tone="action" onClick={() => setMemberSheet('new')} />
        </Group>
      </Section>

      <Section title="Appearance" foot="Buttons and links take the door’s color. On the house in Tasks, a dark window is a job that’s overdue or due this week.">
        <Segmented<ThemePreference>
          label="Theme"
          value={data.settings.theme}
          onChange={(theme) => void saveSetting({ theme })}
          options={[
            { value: 'system', label: 'Automatic' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
        <DoorPicker value={data.settings.door} onChange={(door) => void saveSetting({ door })} />
      </Section>

      <Section title="Reminders" id="reminders">
        <Group>
          <div className="row">
            <span className="row-main">
              <span className="row-title is-wrap">Notify me while Homebase is open</span>
              <span className="row-sub is-wrap">{notificationsSupported ? 'Once a day: what’s due, overdue or ending soon' : 'Not available in this browser'}</span>
            </span>
            <Switch checked={data.settings.reminders} onChange={toggleReminders} label="Notify me while Homebase is open" />
          </div>
          <Row title="Add jobs to my calendar" sub="Homebase can’t notify you while it’s closed. Your calendar can." to="/settings/calendar" wrap />
        </Group>
      </Section>

      <AiAnswersSection />

      <Section title="Your data and privacy" id="data">
        <Group>
          <Row
            title="How your data is kept"
            sub={pick(
              cloudState,
              'Nothing leaves this device unless you save a file yourself',
              'Nothing leaves this device unless you save a file or sign in',
              'A copy of your home is kept in your account',
            )}
            onClick={() => setPrivacyOpen(true)}
            chevron
            wrap
          />
          {/* The row is always there; its line fills in when the browser answers, so nothing below jumps. */}
          <Row title="Storage" sub={<StorageLine persisted={persisted} installMatters={tabMatters} />} wrap />
          <Row
            title="Last backup"
            sub={lastBackupChanges > 0 ? changesText(lastBackupChanges) : undefined}
            value={data.settings.lastBackupAt ? formatRelativeTime(data.settings.lastBackupAt) : 'Never'}
          />
          <LastSyncedRow />
          <Row title={savingBackup ? 'Saving…' : 'Save a backup'} tone="action" onClick={() => void saveBackup()} />
          <ImportButton sub="You’ll see what it replaces before anything changes" />
          <Row title="Erase everything on this device" tone="danger" onClick={() => setEraseOpen(true)} />
        </Group>
        <p className="section-foot">
          Clearing this site’s data, uninstalling the app, or some private-browsing modes delete everything here.{' '}
          {cloudState === 'signed-in' ? CLOUD_COPY.cleared : 'No other device has a copy, so only a backup can bring it back.'}
        </p>
      </Section>

      <Section title="App">
        <Group>
          {!isStandalone() && <Row title={installRowCopy(deviceLabel(readDeviceEnv())).title} onClick={() => setInstallOpen(true)} chevron />}
          <Row title="Share Homebase" onClick={share} chevron />
          <Row title="Privacy policy" to="/legal/privacy" />
          <Row title="Terms of use" to="/legal/terms" />
          <Row title="Open-source licenses" to="/legal/licences" />
          <Row title="Version" value="1.0" />
        </Group>
      </Section>

      {import.meta.env.DEV && (
        <Section title="Advanced">
          <Group>
            <div className="row">
              <span className="row-main">
                <span className="row-title">Key photo debug view</span>
                <span className="row-sub">Shows each step of key detection</span>
              </span>
              <Switch checked={data.settings.keyDebug} onChange={(keyDebug) => void saveSetting({ keyDebug })} label="Key photo debug view" />
            </div>
          </Group>
        </Section>
      )}

      <p className="local-note">{PRODUCT.name} gives general guidance, not professional advice. In an emergency, call 911.</p>

      {memberSheet && household && (
        <MemberSheet
          member={memberSheet === 'new' ? null : memberSheet}
          onClose={() => setMemberSheet(null)}
          onSave={async (member) => {
            const members = household.members.some((m) => m.id === member.id)
              ? household.members.map((m) => (m.id === member.id ? member : m))
              : [...household.members, member];
            await store.saveHousehold({ ...household, members });
            setMemberSheet(null);
          }}
          onRemove={async (member) => {
            await store.saveHousehold({ ...household, members: household.members.filter((m) => m.id !== member.id) });
            setMemberSheet(null);
          }}
        />
      )}

      {eraseOpen && (
        <ConfirmWithBackup
          verb="erase"
          title="Erase everything?"
          message={pick(cloudState, 'Every task, item, key, record and file on this device will be removed. Save a backup first if you might want them back later.') + (cloudState === 'signed-in' ? ` ${CLOUD_COPY.eraseConfirmAddition}` : '')}
          confirmLabel="Erase"
          destructive
          onCancel={() => setEraseOpen(false)}
          onConfirm={async () => {
            try {
              // Signed in: sign out and forget what was synced first, so an empty home is never pushed.
              await cloud?.beforeErase();
              await store.eraseAll();
            } catch {
              // The dialog stays up so the choice is still there to make again.
              toast('That wasn’t erased. Try again.', { tone: 'error' });
              return;
            }
            clearHomeFlags();
            setEraseOpen(false);
            navigate('/welcome', { replace: true });
          }}
        />
      )}

      {installOpen && <InstallSheet onClose={() => setInstallOpen(false)} />}
      {privacyOpen && (
        <Sheet title="How your data is kept" onClose={() => setPrivacyOpen(false)}>
          <dl className="privacy-list">
            <div>
              <dt>Stored on this device</dt>
              <dd>Everything you add: your home, tasks, systems, inventory, cars, records, attached photos and PDFs, and activity. It lives in this browser’s storage for this site.</dd>
            </div>
            <div>
              <dt>What leaves the device</dt>
              <dd>
                {pick(
                  cloudState,
                  'Nothing, unless you save a backup or calendar file yourself. There’s no account, no sync and no analytics. Homie runs on the device; questions aren’t sent anywhere.',
                  CLOUD_COPY.leaves['signed-out'],
                  CLOUD_COPY.leaves['signed-in'],
                )}
                {AI_ANSWERS && ` ${AI_LINE} ${AI_LEFT_OUT}`}
                {GOOGLE_CALENDAR && ' If you connect Google Calendar, your open job names and dates are sent to Google.'}
              </dd>
            </div>
          </dl>
        </Sheet>
      )}
      {backupDialog}
    </Page>
  );
}

function MemberSheet({ member, onClose, onSave, onRemove }: { member: Member | null; onClose: () => void; onSave: (m: Member) => void | Promise<void>; onRemove: (m: Member) => void | Promise<void> }) {
  const [name, setName] = useState(member?.name ?? '');
  const [error, setError] = useState('');
  const saver = useSave();
  const [action, setAction] = useState<'save' | 'remove'>('save');
  const isOwner = member?.role === 'owner';
  return (
    <Sheet
      title={member ? 'Household member' : 'Add someone'}
      onClose={onClose}
      trailing={
        <button
          type="button"
          className="sheet-action is-strong"
          aria-disabled={saver.saving || undefined}
          aria-busy={saver.saving || undefined}
          onClick={() => {
            if (!name.trim()) return setError('Add a name.');
            setAction('save');
            const next: Member = { id: member?.id ?? uid(), name: name.trim(), role: member?.role ?? 'member' };
            void saver.run(() => Promise.resolve(onSave(next)));
          }}
        >
          Save
        </button>
      }
    >
      <SaveFailed show={saver.failed && action === 'save'} />
      <SaveFailed show={saver.failed && action === 'remove'}>That person wasn’t removed. Try again.</SaveFailed>
      <FormGroup>
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus />
      </FormGroup>
      {member && !isOwner && (
        <div className="button-stack">
          <button type="button" className="button is-danger-quiet" aria-disabled={saver.saving || undefined} aria-busy={(saver.saving && action === 'remove') || undefined} onClick={() => { setAction('remove'); void saver.run(() => Promise.resolve(onRemove(member))); }}>
            Remove from household
          </button>
        </div>
      )}
    </Sheet>
  );
}
