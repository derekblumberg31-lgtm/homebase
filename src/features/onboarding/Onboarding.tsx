import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { PRODUCT } from '../../app/areas';
import { useCloud, useCloudState } from '../../cloud/cloudContext';
import { CLOUD_COPY, pick } from '../../cloud/copy';
import { SignInSheet } from '../../cloud/SignInSheet';
import { useData, useNow, useStore } from '../../data/DataProvider';
import { uid } from '../../data/ids';
import type { PropertyType } from '../../data/types';
import { FormGroup, SelectField, TextField, Segmented } from '../../ui/controls';
import { deviceLabel, installMatters, mayOpenEmptyWhenInstalled, readDeviceEnv } from '../../lib/dataSafety';
import { ArrowLeft } from '../../ui/Icons';
import { AgreeLine, recordAgreement } from '../legal/agreement';
import { HouseDrawing } from '../home/HouseDrawing';
import { currentSeason, skyAt } from '../home/insights';
import { DoorPicker } from '../settings/DoorPicker';
import { ImportButton } from '../settings/ImportButton';
import { InstallSheet } from '../settings/InstallSheet';
import { SaveFailed, useSave } from '../../ui/save';

const ONBOARDING_FAILED = 'That wasn’t saved. Your answers are still here, so you can try again. If it keeps failing, the device may be out of space.';

/** First run: a welcome, then one short form, then the task list. Address, year built and the rest wait in Home details. */
export function Onboarding() {
  const store = useStore();
  const { settings } = useData();
  const now = useNow();
  const sky = skyAt(now);
  const season = currentSeason(now);
  const cloud = useCloud();
  const cloudState = useCloudState();
  const [signInOpen, setSignInOpen] = useState(false);
  const navigate = useNavigate();
  const [step, setStep] = useState<'welcome' | 'home'>('welcome');
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [type, setType] = useState<PropertyType>('house');
  const [ownership, setOwnership] = useState<'own' | 'rent'>('own');
  const [gas, setGas] = useState<'yes' | 'no' | 'unsure'>('unsure');
  const [error, setError] = useState('');
  const [installOpen, setInstallOpen] = useState(false);
  const saver = useSave();
  const env = useMemo(readDeviceEnv, []);
  const tabMatters = installMatters(env);
  const fromSafari = mayOpenEmptyWhenInstalled(env);
  const label = deviceLabel(env);

  async function saveHome(event: FormEvent) {
    event.preventDefault();
    const firstName = name.trim();
    if (!firstName) {
      setError('Add your first name so Homebase knows who you are.');
      return;
    }
    setError('');
    const ok = await saver.run(async () => {
      await store.saveProperty({ nickname: nickname.trim() || 'My home', type, ownership });
      // Gas decides whether the Health Check's gas-shutoff step applies; "Not sure" saves nothing.
      await store.updateSettings({ hasGas: gas === 'yes' ? true : gas === 'no' ? false : undefined });
      // Last, because this is what opens the app: a save that stops halfway leaves the form here to try again.
      const now = new Date().toISOString();
      await store.saveHousehold({
        id: 'household',
        name: `${firstName}’s home`,
        members: [{ id: uid(), name: firstName, role: 'owner' }],
        createdAt: now,
        onboardedAt: now,
      });
    });
    if (ok) navigate('/tasks', { replace: true });
  }

  return (
    <div className="onboarding">
      <div className={`onboarding-card${step === 'welcome' ? ' is-welcome' : ''}`}>
        {step === 'welcome' && (
          <>
            <div className="scene" data-sky={sky} data-season={season}>
              <HouseDrawing sky={sky} season={season} />
            </div>
            <h1>One place for your home</h1>
            <p className="lead">
              {PRODUCT.name} keeps what needs doing, what you own, where the paperwork is, and help for when something breaks.
            </p>
            <p className="lead">{pick(cloudState, 'Everything stays on this device. No account, no sync. Save a backup file from Settings to keep a copy.', CLOUD_COPY.onboarding)}</p>
            {tabMatters && (
              <>
                <p className="lead">
                  {label === 'Mac' ? 'Using Safari? Add Homebase to your Dock first, then set it up there.' : `On ${label}? Add Homebase to your Home Screen first, then set it up there.`}
                </p>
                <button type="button" className="text-button" onClick={() => setInstallOpen(true)}>
                  How to add it
                </button>
              </>
            )}
            <div className="button-stack">
              <button
                type="button"
                className="button is-primary is-block"
                onClick={() => {
                  recordAgreement();
                  setStep('home');
                }}
              >
                Set up your home
              </button>
              <ImportButton label={fromSafari ? 'Started in Safari? Restore your backup' : 'Restore from a backup'} className="button is-quiet is-block" />
              {cloud && cloud.phase !== 'signed-in' && (
                <button type="button" className="button is-quiet is-block" onClick={() => setSignInOpen(true)}>
                  Sign in to bring your home here
                </button>
              )}
              <AgreeLine lead="By setting up, restoring or signing in" />
            </div>
            {signInOpen && cloud && <SignInSheet cloud={cloud} onClose={() => setSignInOpen(false)} />}
            {fromSafari && <p className="section-foot">To make one, open Homebase in Safari, go to Settings and choose Save a backup.</p>}
          </>
        )}

        {step === 'home' && (
          <form onSubmit={saveHome} noValidate>
            <button type="button" className="back-link" onClick={() => setStep('welcome')}>
              <ArrowLeft size={17} />
              Back
            </button>
            <h1>About your home</h1>
            <p className="lead">Only your name is needed. You can add the address, year built and other people later.</p>
            <SaveFailed show={saver.failed}>{ONBOARDING_FAILED}</SaveFailed>
            <div className="section">
              <FormGroup>
                <TextField label="Your first name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" error={error} autoFocus />
                <TextField label="What you call your home" optional value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Maple Street" />
                <SelectField label="Type of home" value={type} onChange={(e) => setType(e.target.value as PropertyType)}>
                  <option value="house">House</option>
                  <option value="townhouse">Townhouse</option>
                  <option value="condo">Condo</option>
                  <option value="apartment">Apartment</option>
                  <option value="other">Something else</option>
                </SelectField>
              </FormGroup>
            </div>
            <div className="section">
              <p className="field-label is-standalone" aria-hidden="true">Own or rent</p>
              <Segmented
                label="Own or rent"
                value={ownership}
                onChange={setOwnership}
                options={[
                  { value: 'own', label: 'I own it' },
                  { value: 'rent', label: 'I rent it' },
                ]}
              />
            </div>
            <div className="section">
              <p className="field-label is-standalone" aria-hidden="true">Does it have gas service?</p>
              <Segmented
                label="Does it have gas service?"
                value={gas}
                onChange={setGas}
                options={[
                  { value: 'yes', label: 'Has gas' },
                  { value: 'no', label: 'No gas' },
                  { value: 'unsure', label: 'Not sure' },
                ]}
              />
              <p className="section-foot">A gas stove, furnace, water heater or dryer means yes. This decides whether your checklist includes the gas shutoff.</p>
            </div>
            <div className="section">
              {/* Saved at once, so the app takes the color as they choose. If that fails, the door stays as it was. */}
              <DoorPicker value={settings.door} onChange={(door) => void store.updateSettings({ door }).catch(() => undefined)} />
            </div>
            <div className="button-stack">
              <button type="submit" className="button is-primary is-block" aria-disabled={saver.saving || undefined} aria-busy={saver.saving || undefined}>
                Open Homebase
              </button>
            </div>
          </form>
        )}

        {installOpen && <InstallSheet onClose={() => setInstallOpen(false)} />}
      </div>
    </div>
  );
}
