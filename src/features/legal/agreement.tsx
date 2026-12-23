import { AI_ANSWERS } from '../../cloud/aiAnswers';
import { GOOGLE_CALENDAR } from '../../cloud/googleCalendar';
import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { readFlag, writeFlag } from '../../lib/deviceFlags';
import { useDialogFocus } from '../../ui/overlays';

// Kept apart from legal.ts, so the long texts load only when someone opens them.

/** Changing this asks everyone to agree again the next time they open Homebase. */
// AI answers and Google Calendar change what can leave the device, so switching either on asks everyone again.
export const LEGAL_VERSION = `2026-11-16${AI_ANSWERS ? '-ai' : ''}${GOOGLE_CALENDAR ? '-google' : ''}`;

/** True once this device has agreed to the current terms and privacy policy. */
export function hasAgreed(): boolean {
  return readFlag('homebase:terms-accepted') === LEGAL_VERSION;
}

export function recordAgreement(): void {
  writeFlag('homebase:terms-accepted', LEGAL_VERSION);
}

/** The sentence under a button that says what pressing it agrees to. */
export function AgreeLine({ lead }: { lead: string }) {
  return (
    <p className="agree-line">
      {lead}, you agree to the <Link to="/legal/terms">Terms of use</Link> and <Link to="/legal/privacy">Privacy policy</Link>.
    </p>
  );
}

/**
 * Asks once per version of the terms. Someone who set up their home before the terms existed, or who
 * arrived by restoring a backup or signing in, agrees here before using the app.
 */
export function TermsGate() {
  const [agreed, setAgreed] = useState(hasAgreed);
  if (agreed) return null;
  return (
    <TermsDialog
      onAgree={() => {
        recordAgreement();
        setAgreed(true);
      }}
    />
  );
}

function TermsDialog({ onAgree }: { onAgree: () => void }) {
  const titleId = useId();
  // Escape does nothing here: the only ways on are to agree or to read the documents.
  const ref = useDialogFocus(() => {});
  return createPortal(
    <div className="alert-overlay">
      <div ref={ref} className="alert" role="alertdialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="alert-content">
          <h2 id={titleId}>Terms and privacy</h2>
          <div className="alert-message">
            Homebase gives general guidance, not professional advice, and it is not an emergency service. To carry on, agree to the <Link to="/legal/terms">Terms of use</Link> and{' '}
            <Link to="/legal/privacy">Privacy policy</Link>.
          </div>
        </div>
        <div className="alert-actions is-stacked">
          <button type="button" className="is-confirm" onClick={onAgree} data-autofocus>
            Agree and continue
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
