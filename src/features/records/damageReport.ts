import { formatDate, toDateInput } from '../../lib/dates';

/** A prefilled "other" record for documenting damage: photos, what happened, and the claim number. */
export function damageReportHref(what = '') {
  const date = toDateInput();
  const title = `Damage report${what ? `: ${what}` : ''}, ${formatDate(date)}`;
  const notes = ['What happened:', 'When it was noticed:', 'Rooms and items affected:', 'What was done to stop it:', 'Insurance claim number:'].join('\n');
  return `/records?new=other&title=${encodeURIComponent(title)}&notes=${encodeURIComponent(notes)}`;
}

/** The same for a car, with room for the other driver's details. */
export function carDamageHref(itemId?: string) {
  const notes = ['Where and when:', 'Other driver (name, phone, plate):', 'Their insurance and policy number:', 'Police report number:', 'Insurance claim number:'].join('\n');
  return `/records?${new URLSearchParams({ new: 'other', title: `Car damage report, ${formatDate(toDateInput())}`, notes, ...(itemId ? { itemId } : {}) })}`;
}
