import { AI_PRIVACY, validContact } from '../../cloud/legalPages';

/**
 * The privacy policy and terms of use, as data, so the pages, the agreement step and the tests read
 * the same text. Every statement here has to stay true of the app: when a feature starts sending
 * something off the device, change this file in the same commit and bump LEGAL_VERSION in agreement.tsx.
 */

export const LEGAL_EFFECTIVE = 'December 29, 2026';

/** A paragraph, or a list of points. */
export type LegalBlock = string | string[];

export interface LegalSection {
  title: string;
  body: LegalBlock[];
}

export interface LegalDoc {
  id: 'privacy' | 'terms';
  title: string;
  summary: string;
  sections: LegalSection[];
}

/** The published contact address, or null while the owner hasn't set one. */
export function legalContact(raw: unknown = import.meta.env.VITE_PRIVACY_CONTACT): string | null {
  return validContact(raw) ? raw.trim() : null;
}

const contactLine = (contact: string | null, what: string) =>
  contact ? `${what}: ${contact}` : 'No contact address has been published yet. Until one is, use the controls in Settings to export or delete your information.';

/** `cloud` is true in a build that offers sign-in and sync; the policy only describes what the build can do. */
export function privacyDoc(cloud: boolean, contact: string | null, ai = false, google = false): LegalDoc {
  const sections: LegalSection[] = [
    {
      title: 'The short version',
      body: [
        cloud
          ? `Homebase keeps your home on your device. Nothing leaves it unless you save a file yourself, ${ai ? 'choose to sign in and sync, or turn on AI answers' : 'or choose to sign in and sync'}.`
          : 'Homebase keeps your home on your device. Nothing leaves it unless you save a file yourself. There is no account and no sync.',
        'Homebase has no ads, no analytics and no tracking, and it does not sell or rent your information to anyone.',
      ],
    },
    {
      title: 'What is stored on your device',
      body: [
        'Everything you add: your household and first name, your home’s details and address if you enter one, rooms, systems, belongings, cars and their mileage, keys, tasks, records, notes, contacts for contractors, activity, and attached photos and PDFs. It lives in this browser’s storage for this site.',
        'Homebase also keeps a few small settings in the browser, such as your light or dark theme, which notices you have hidden, and the version of these terms you agreed to. It sets no advertising or tracking cookies.',
      ],
    },
    {
      title: 'Photos and the camera',
      body: [
        'When you photograph a key or an appliance label, the photo is read on your device. The software that reads it is downloaded to your device and runs there; the photo is not sent to Homebase or to anyone else for that.',
        cloud
          ? 'Photos you choose to save become part of your home. If you sign in, they are copied to your account with the rest of it.'
          : 'Photos you choose to save become part of your home on this device and are included in backup files.',
        'A clear photo of a key can be used to copy it. Treat key photos, and any backup file that contains them, the way you would treat the key.',
      ],
    },
    {
      title: 'Homie, the built-in assistant, and reminders',
      body: [
        ...(ai ? [`Homie’s guides run on your device. ${AI_PRIVACY[0]}`, ...AI_PRIVACY.slice(1)] : ['Homie runs on your device. Your questions are not sent anywhere and no outside AI service is used.']),
        'Reminders are made on your device while Homebase is open. There is no push service, so nothing about your tasks is sent to a server to notify you.',
      ],
    },
    {
      title: 'What leaves your device',
      body: [
        [
          'A backup file, when you save one. It holds your whole home, including photos and files, and it is not encrypted. Keep it somewhere private.',
          'A calendar file or a printed home report, when you make one.',
          ...(cloud ? ['A copy of your home, if you sign in. See the next section.'] : []),
        ],
        'Like any website, the company that hosts Homebase’s files (GitHub Pages at the time of writing) receives your IP address and browser type when the app loads, and keeps its own logs. Homebase does not add anything to those requests.',
      ],
    },
  ];

  if (cloud) {
    sections.push(
      {
        title: 'If you choose to sign in',
        body: [
          'Signing in is optional. When you do, Homebase keeps one copy of your home in your account so you can use it on another device.',
          [
            'What is stored: your whole home, including tasks, systems, items, cars, records, notes, photos and attached files. That can include things like shut-off locations and anything you type into a note.',
            'Where: with Supabase, our service provider, and the cloud host it uses, in the region chosen when the service was set up.',
            'Who can read it: only your sign-in can read it through the app. The copy is not end-to-end encrypted, so it could be accessed by whoever runs the Homebase service.',
            'What we collect about you: your email address. If you sign in with Google, Google also sends your name and profile picture. They are kept with your account record by Supabase; Homebase doesn’t use or show them. ' +
              (google ? 'Signing in gives Homebase your email and basic profile only. Google Calendar is separate, and described below.' : 'Homebase asks Google for your email and basic profile only, and nothing from your Google Calendar or other Google services.'),
            'What is saved with each copy: a short label for the device that saved it (such as “iPhone” or “Mac”) and a random device id.',
            'What the sign-in service records: Supabase keeps sign-in records for your account, such as the times you signed in, your IP address and your browser.',
          ],
          'Your information is used only to sign you in and keep your devices in step. It is shared with no one except the service providers named here, or when the law requires it.',
        ],
      },
      {
        title: 'Calendar link',
        body: [
          'If you make a calendar link, Homebase stores a list of your open job names, their dates and repeat rules so calendar apps can read it. It leaves out addresses, costs, notes, locations, systems and contacts. Anyone who has the link can see those job names and dates, so don’t share it. You can get a new link at any time, and the old one stops working at once.',
          'Calendar apps fetch the link from their own servers and keep a copy there. A new link stops them getting updates but doesn’t remove a copy they already hold; remove the subscription in that app too.',
        ],
      },
      ...(google
        ? [
            {
              title: 'Google Calendar',
              body: [
                'Connecting Google Calendar is optional and separate from signing in. Homebase makes one calendar in your Google account and can see and change only that calendar, not your others.',
                [
                  'What is sent to Google: the name and next date of each open job. Not addresses, costs, notes, locations, systems or contacts.',
                  'What is read from Google: the names, dates and other details of events in the Homebase calendar. Homebase keeps the names and dates, to update your jobs and to add events you put there as jobs.',
                  'What is stored: the key Google gives us for that calendar, and which calendar it is, with your account at Supabase. The app can’t read the stored key; it is given one that lasts about an hour.',
                ],
                'Homebase’s use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. It is used only to keep the two calendars in step.',
                'Disconnect in Settings, under calendar, and the key is deleted and handed back to Google. The Homebase calendar stays in your Google account until you delete it there. Deleting your Homebase account also deletes the key.',
              ],
            },
          ]
        : []),
    );
  }

  sections.push(
    {
      title: 'Keeping and deleting your information',
      body: [
        [
          'On your device: it stays until you erase it in Settings, clear this site’s data in your browser, or remove the app.',
          ...(cloud
            ? ['In your account: it stays until you choose “Delete my account and cloud copy” in Settings, which removes both. Erasing this device does not delete your account’s copy.']
            : []),
          'Backup, calendar and report files you saved are yours to keep or delete. Homebase has no copy of them.',
        ],
      ],
    },
    {
      title: 'Your choices',
      body: [
        'You can see and correct everything Homebase holds by opening it. You can take a full copy with Save a backup, and delete it with the controls above. Depending on where you live, the law may give you further rights over your information; the contact below is where to ask.',
      ],
    },
    {
      title: 'Children',
      body: ['Homebase is for adults managing a home. It is not directed to children under 13, and it does not knowingly collect information from them.'],
    },
    {
      title: 'Changes to this policy',
      body: ['If this policy changes, the date at the top changes with it. If the change affects how your information is handled, Homebase asks you to read and agree again before you carry on.'],
    },
    {
      title: 'Contact',
      body: [contactLine(contact, 'For privacy questions, or to ask for your information to be deleted')],
    },
  );

  return {
    id: 'privacy',
    title: 'Privacy policy',
    summary: 'How Homebase handles your information, in plain words.',
    sections,
  };
}

export function termsDoc(cloud: boolean, contact: string | null, ai = false): LegalDoc {
  const sections: LegalSection[] = [
    {
      title: 'Agreeing to these terms',
      body: [
        'These terms are an agreement between you and Homebase (“Homebase”, “we”). By setting up, restoring, signing in to or otherwise using Homebase, you agree to them and to the Privacy policy. If you don’t agree, don’t use Homebase.',
        'You must be at least 18, or the age of legal adulthood where you live, to use Homebase.',
      ],
    },
    {
      title: 'What Homebase is',
      body: [
        'Homebase is a personal record-keeping and reminder tool for a home and its cars. It is provided free of charge. It is not a home inspection, a vehicle inspection, a repair service, an emergency service, a locksmith, an insurer or a professional adviser of any kind.',
      ],
    },
    {
      title: 'General information, not professional advice',
      body: [
        `Homie’s ${ai ? 'guides, its AI answers' : 'guides'}, seasonal suggestions, the Home Health Check, starter jobs, car upkeep, typical lifespans, service intervals and cost figures are general information. They are written without seeing your home or your car and they may be wrong, incomplete or unsuitable for them.`,
        [
          'They are not a diagnosis, an inspection or the advice of a licensed professional.',
          'Follow the manufacturer’s instructions, your car’s owner’s manual and your local building, electrical, gas and fire codes. Where those differ from Homebase, they win.',
          'Use a licensed professional for gas, electrical, structural, roofing, heating and cooling, asbestos, lead, mould and any other work that could cause injury or damage if done wrong.',
          'Use a qualified mechanic for brakes, steering, airbags, fuel lines, the high-voltage parts of a hybrid or electric car, and any other work that could make a car unsafe. Never work under a car held up only by a jack.',
          'Due dates for car jobs are worked out from the mileage you enter. They are estimates.',
          'You decide what work to do, and you do it at your own risk.',
        ],
      ],
    },
    {
      title: 'Emergencies',
      body: [
        'Homebase is not an emergency service and cannot call for help. If you smell gas, see fire or smoke, suspect carbon monoxide, or anyone may be in danger, leave the home, or stop and get away from the car, and call 911 or your local emergency number. Do not stop to read a guide first.',
      ],
    },
    {
      title: 'Reminders and dates are not guaranteed',
      body: [
        'Homebase can only remind you while it is open on your device, and a browser can clear its data without warning. Do not rely on it as your only reminder for anything where a missed date could cause harm or loss, such as smoke and carbon monoxide alarm tests, warranty and insurance deadlines, permits or inspections.',
      ],
    },
    {
      title: 'Keys',
      body: [
        [
          'A key match is an estimate made from a photo. It can be wrong. Confirm the blank with the original key at the shop before anything is cut or ordered.',
          'Only identify or copy keys you own or have permission to copy. Respect keys marked “Do not duplicate”, restricted keyways, and the rules of your lease, landlord or employer.',
          'A photo of a key can be used to copy it. You are responsible for who can see your key photos and backup files.',
        ],
      ],
    },
    {
      title: 'Scanned labels and other things Homebase reads',
      body: ['Text read from a photo, such as a model or serial number, can be misread. Check it against the label before you rely on it for a part, a repair or a warranty claim.'],
    },
    {
      title: 'Your information and backups',
      body: [
        'What you put in Homebase is yours. You are responsible for its accuracy and for keeping your own backup.',
        cloud
          ? 'Your home is stored in your browser, which can delete it. Sync is provided as it is and can fail, pause or be withdrawn. Homebase is not responsible for information that is lost, damaged or unavailable, so save a backup file regularly.'
          : 'Your home is stored in your browser, which can delete it, and no other copy exists unless you save one. Homebase is not responsible for information that is lost or damaged, so save a backup file regularly.',
      ],
    },
  ];

  if (cloud) {
    sections.push({
      title: 'Accounts',
      body: [
        'Signing in is optional. Keep your sign-in secure; you are responsible for what is done through it. We may suspend or close an account that is used to break these terms or to harm the service or other people. You can delete your account at any time in Settings.',
      ],
    });
  }

  sections.push(
    {
      title: 'Using Homebase fairly',
      body: [
        'Use Homebase only for lawful purposes and for homes and cars you own, rent or have permission to manage. Don’t use it to gain entry anywhere you are not allowed, to store other people’s information without their knowledge, or to interfere with the service.',
      ],
    },
    {
      title: 'Other companies’ services',
      body: [
        cloud
          ? 'Homebase relies on services run by others, including the web host, Supabase and, if you use it, Google sign-in and your calendar app. Shops, locksmiths, contractors and other businesses you deal with are separate from Homebase. We are not responsible for what they do, charge or advise.'
          : 'Homebase relies on a web host run by another company, and the calendar app you choose is run by its maker. Shops, locksmiths, contractors and other businesses you deal with are separate from Homebase. We are not responsible for what they do, charge or advise.',
      ],
    },
    {
      title: 'The app itself',
      body: [
        'Homebase is licensed to you for personal, non-commercial use. It includes open-source software, listed under Open-source licenses, which is covered by its own licenses. We may change, pause or end Homebase or any part of it at any time. Save a backup first if you rely on it.',
      ],
    },
    {
      title: 'No warranty',
      body: [
        'Homebase is provided “as is” and “as available”, without warranties of any kind, whether express or implied, including implied warranties of merchantability, fitness for a particular purpose, accuracy and non-infringement. We do not promise that Homebase will be uninterrupted, error-free or secure, or that anything it tells you is correct for your home or your car.',
      ],
    },
    {
      title: 'Limit of liability',
      body: [
        'To the fullest extent the law allows, Homebase and the people who make and run it are not liable for any indirect, incidental, special, consequential or punitive damages, or for any personal injury, property damage, loss of data, lockout, cost of repairs or replacement, or missed deadline, arising from your use of Homebase or your reliance on anything in it.',
        'To the fullest extent the law allows, our total liability for any claim about Homebase is limited to the greater of the amount you paid us for it in the twelve months before the claim and US $50.',
        'Some places do not allow some of these limits. Where that is so, they apply to you only as far as the law permits, and nothing here removes rights the law says cannot be removed.',
      ],
    },
    {
      title: 'Your responsibility',
      body: ['If your misuse of Homebase or your breach of these terms leads to a claim against Homebase, you agree to cover the reasonable costs of that claim, as far as the law allows.'],
    },
    {
      title: 'Changes to these terms',
      body: [
        'If these terms change, the date at the top changes with them and Homebase asks you to read and agree again before you carry on. If part of these terms cannot be enforced, the rest still applies. These terms and the Privacy policy are the whole agreement between you and Homebase about the app.',
      ],
    },
    {
      title: 'Contact',
      body: [contactLine(contact, 'For questions about these terms')],
    },
  );

  return {
    id: 'terms',
    title: 'Terms of use',
    summary: 'What Homebase is, what it is not, and what you agree to by using it.',
    sections,
  };
}

/** Software shipped inside Homebase, with the licence each is under. */
export function licenceList(cloud: boolean): { name: string; licence: string; note?: string }[] {
  return [
    { name: 'React and React DOM', licence: 'MIT License' },
    { name: 'React Router', licence: 'MIT License' },
    { name: 'Workbox', licence: 'MIT License', note: 'Offline support' },
    ...(cloud ? [{ name: 'Supabase JavaScript client', licence: 'MIT License', note: 'Sign-in and sync' }] : []),
    { name: 'OpenCV.js 4.10.0', licence: 'Apache License 2.0', note: 'Reads key photos on your device' },
    { name: 'Tesseract.js 5.1.1 and tesseract.js-core', licence: 'Apache License 2.0', note: 'Reads stamped and printed text on your device' },
    { name: 'Tesseract English model', licence: 'Apache License 2.0' },
    { name: 'IBM Plex Sans and IBM Plex Mono', licence: 'SIL Open Font License 1.1', note: 'Typefaces' },
  ];
}
