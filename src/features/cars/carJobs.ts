import type { Fuel } from '../../data/types';

/** Every so many miles, every so many days, or whichever of the two comes first. */
export interface CarRule {
  every?: number;
  orDays?: number;
}

export interface CarJob extends CarRule {
  /** Also the task's `typeId`. */
  key: string;
  /** What the task is called. */
  name: string;
  group: 'missed' | 'regular' | 'later';
  /** One line on why it matters, and what else to know once it's on the list. */
  why: string;
  tip?: string;
  /** How people say it when they type it themselves. */
  said: RegExp;
  /** Left out: every car. */
  fuels?: Fuel[];
  awd?: true;
  cost?: number;
}

const ENGINE: Fuel[] = ['gas', 'hybrid', 'diesel'];

export const CAR_JOB_GROUPS: { id: CarJob['group']; title: string }[] = [
  { id: 'missed', title: 'Often missed' },
  { id: 'regular', title: 'The regular ones' },
  { id: 'later', title: 'At higher mileage' },
];

/**
 * What cars need, and how often. These are typical figures for cars sold in the US (AAA, NHTSA and
 * O'Reilly schedules, checked December 2026); the owner's manual decides, and the page says so.
 */
export const CAR_JOBS: CarJob[] = [
  { key: 'car-tires', name: 'Check the tire pressure', group: 'missed', orDays: 30, why: 'Low tires wear out early and can fail at speed.', tip: 'Check them cold, and the spare too.', said: /\btire pressure|(air|pressure) in the tires|(top up|inflate|pump up) the tires/ },
  { key: 'car-brake-fluid', name: 'Replace the brake fluid', group: 'missed', orDays: 730, why: 'It soaks up water from the air, which weakens the brakes.', tip: 'It goes by age, not miles. A job for a shop.', said: /\bbrake fluid/ },
  { key: 'car-cabin', name: 'Replace the cabin air filter', group: 'missed', every: 15_000, orDays: 365, why: 'It cleans the air you breathe in the car.', tip: 'Most are behind the glovebox, with no tools needed.', said: /\bcabin (air )?filter/, cost: 24 },
  { key: 'car-coolant', name: 'Have the coolant tested', group: 'missed', fuels: ENGINE, orDays: 730, why: 'Old coolant stops protecting the engine from rust, heat and freezing.', tip: 'The shop can say if it needs changing.', said: /^(?!.*\b(ac|a\/c|air condition\w*)\b).*\b(coolant|antifreeze)/ },
  { key: 'car-battery', name: 'Have the car battery tested', group: 'missed', orDays: 365, why: 'Most last 3 to 5 years and give little warning.', tip: 'Many auto parts stores test them free.', said: /\b(car|truck|vehicle|12.?v(olt)?)('?s)? batter/ },
  { key: 'engine-air', name: 'Replace the engine air filter', group: 'missed', fuels: ENGINE, every: 20_000, why: 'A clogged one costs power.', tip: 'It’s in a box under the hood, and most open without tools.', said: /\bengine air filter|\bair filter\b.*\b(car|truck|engine)\b|\b(car|truck)('?s)? air filter/, cost: 22 },
  { key: 'car-recalls', name: 'Check the car for recalls', group: 'missed', orDays: 180, why: 'Dealers fix recalls free, but the letter can go to an old address.', tip: 'Look up your VIN at nhtsa.gov/recalls.', said: /\b(car|vehicle|safety) recalls?\b|\bcheck (the |my |our )?(car |truck |vehicle )?for recalls\b/ },
  { key: 'car-differential', name: 'Change the differential fluid', group: 'missed', awd: true, every: 45_000, why: 'All-wheel drive has extra gears with fluid of their own, and it’s easy to forget they’re there.', said: /\b(differential|diff|transfer case) (fluid|oil)/ },
  { key: 'car-hybrid-filter', name: 'Clean the hybrid battery’s air filter', group: 'missed', fuels: ['hybrid'], every: 20_000, why: 'Many hybrids cool the big battery through a vent by the back seat.', tip: 'Dust and pet hair block it.', said: /\bhybrid battery.*filter/ },

  { key: 'car-oil', name: 'Change the oil and filter', group: 'regular', fuels: ENGINE, every: 5000, orDays: 180, why: 'Old oil wears the engine out.', tip: 'Newer cars on synthetic oil often go 7,500 miles or more, so check the manual.', said: /^(?!.*\b(furnace|boiler|burner|heater|tank|mower|generator|blower|tiller)\b).*(\boil (and filter )?chang|\boil filter\b|\bchange (the |my |our )?(car('?s)? |truck('?s)? |engine |motor )?oil\b|\b(engine|motor) oil\b)/ },
  { key: 'car-rotate', name: 'Rotate the tires', group: 'regular', every: 6000, why: 'Moving them around makes the set wear evenly and last longer.', said: /\b(rotate|swap) (the |my |our )?tires|\btire rotation/ },
  { key: 'car-wipers', name: 'Replace the wiper blades', group: 'regular', orDays: 365, why: 'Sun dries out the rubber.', tip: 'Change them sooner if they streak or chatter.', said: /\bwipers?\b|\bwiper blades?/ },

  { key: 'car-transmission', name: 'Have the transmission fluid checked', group: 'later', fuels: ENGINE, every: 30_000, why: 'It’s a cheap check that can save a very expensive part.', said: /\btransmission (fluid|oil|service|flush)|\b(flush|service) (the |my |our )?transmission\b/ },
  { key: 'car-belt', name: 'Replace the drive belt', group: 'later', fuels: ['gas', 'diesel'], every: 60_000, orDays: 1460, why: 'It runs the charging, and on many cars the cooling.', tip: 'Cracks or a squeal mean it’s time.', said: /\b(drive|serpentine|fan|alternator) belt/ },
  { key: 'car-plugs', name: 'Replace the spark plugs', group: 'later', fuels: ['gas', 'hybrid'], every: 80_000, why: 'Worn plugs waste gas and cause misfires.', tip: 'The manual gives the mileage for yours.', said: /\bspark plugs?/ },
  { key: 'car-timing', name: 'Replace the timing belt', group: 'later', fuels: ENGINE, every: 80_000, why: 'Only if your engine has a belt; many have a chain, which needs nothing.', tip: 'When a belt snaps it can wreck the engine.', said: /\b(timing|cam) belt/ },
];

export const carJob = (typeId: string) => CAR_JOBS.find((job) => job.key === typeId);

/** The rule in days for a job with no car to go by, at about 12,000 miles a year. Rounded down: early beats late. */
export function typicalDays({ every = 0, orDays }: CarRule): number {
  if (orDays) return orDays;
  const months = Math.floor(every / 1000);
  return months >= 24 ? Math.floor(months / 12) * 365 : months * 30;
}

/** The rule the way a task keeps it. */
export const repeatOf = (rule: CarRule) => ({ byMiles: rule.every ? { every: rule.every, orDays: rule.orDays } : undefined, intervalDays: typicalDays(rule) });

/** What the task's note says. */
export const noteFor = ({ why, tip }: CarJob) => [why, tip].filter(Boolean).join(' ');
