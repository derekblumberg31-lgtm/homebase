import type { HomeData } from '../../data/store';
import { formatDate, toDateInput } from '../../lib/dates';
import { plural } from '../../lib/plural';
import { CAR_JOBS, repeatOf, type CarJob } from '../cars/carJobs';
import { aboutMiles, aboutPace, lastReading, milesText, repeatText } from '../cars/miles';
import { carMeant, isCar, upkeepFor, withoutName, type Car } from '../cars/upkeep';
import { compareUrgency, withInfo } from '../tasks/taskMath';
import { CAR_SOURCE } from './carGuides';
import { link, tidy } from './phrases';
import type { Answer } from './provider';
import { subjectOf, whenDue } from './saved';

// What Homie says about this home's own cars: the miles, the VIN, what's due, and what people forget.

/** Only the owner can say, so with no car saved the answer is to save it. */
const ASKS_ABOUT_MINE = /^(what|whats|how|which|show|tell)\b.*\b(colou?r|how old|old is|(what|which) (year|model)|licen[sc]e plate|plate number|tire size)\b/;
/** The car's own miles, not "what mileage should I change the oil at?" */
const ASKS_MILES = /^(?!.*\b(gas|good|high|average|should|last|between|until|before|left|can|often|change|rotate|need|oil)\b).*\b(mileage|odometer|how many miles)\b/;

const ASKS_MISSED =
  /\b(people|owners|drivers|folks|everyone|often|commonly|usually|always|easy to|easily|shouldnt)\b.*\b(forg[eo]t|miss|skip|overlook|neglect)\w*\b|\b(forgotten|missed|overlooked|neglected|skipped)\b.*\b(maintenance|upkeep|jobs?|services?|things?|items?|stuff)\b|\b(what|maintenance|upkeep|jobs|things)\b.*\b(am i|are we|have i|have we|did i) (\w+ )?(miss(ing|ed)|forg[eo]t\w*|skipp(ing|ed)|overlook(ing|ed)|neglect(ing|ed))\b/;

const ASKS_NEEDS = /\b(needs?|due|overdue|maintenance|maintain|upkeep|checklist|schedule|jobs?|tasks?|services?|servicing|serviced|take care|look after|coming up|should (i|we) (be )?do(ing)?)\b/;
/** Left over when no one job is named: "what maintenance does my car need?", but not "when is my oil change due?" */
const WHOLE_CAR =
  /^(car|truck|van|suv|minivan|vehicle|auto|automobile|due|overdue|maintenance|maintain|upkeep|checklist|schedule|job|task|service|servicing|attention|care|after|upcoming|something|anything|thing|stuff|work|regular|routine|basic|usual|list|reminder|keep)$/;

const row = (job: CarJob) => `${job.name}: ${repeatText(repeatOf(job)).toLowerCase()}`;
/** For a car nobody has described yet. */
const MOST_CARS = CAR_JOBS.filter((job) => !job.awd && (!job.fuels || job.fuels.includes('gas')));
const pageOf = ({ id }: Car, ask = '') => `/property/items/${id}${ask}`;
const ADD_CAR = link('Add my car', '/property/cars?new=1');

/** One car's answer, or a line for each. */
const each = (cars: Car[], of: (car: Car) => string): Pick<Answer, 'title' | 'text' | 'steps'> =>
  cars.length === 1 ? { title: cars[0].name, text: of(cars[0]) } : { text: 'Your cars:', steps: cars.map((car) => `${car.name}: ${of(car)}`) };

export function carAnswer(question: string, data: HomeData, now: number): Answer | null {
  const q = tidy(question);
  const car = carMeant(question, data.items);
  const cars = car ? [car] : data.items.filter(isCar);
  const jobs = car ? upkeepFor(car, data.tasks) : MOST_CARS;
  const missed = jobs.filter((job) => job.group === 'missed');
  const choose = car ? [link('Choose jobs to add', pageOf(car, '?upkeep=1'))] : cars.length ? cars.slice(0, 3).map((c) => link(`Check ${c.name}`, pageOf(c, '?upkeep=1'))) : [ADD_CAR];

  if (/\bvin\b/.test(q) && !/\brecalls?\b/.test(q)) {
    if (cars.some((c) => c.serial)) return { ...each(cars, (c) => (c.serial ? `VIN ${c.serial}` : 'no VIN saved yet')), source: 'Your cars', actions: [link('Open it', car ? pageOf(car) : '/property/cars')] };
    return {
      text: 'You haven’t saved a VIN yet. It’s on the driver’s side of the dashboard, seen through the windshield, and on your registration and insurance card.',
      source: 'Your cars',
      actions: [car ? link('Add it', pageOf(car, '?edit=1')) : cars.length ? link('Open my cars', '/property/cars') : ADD_CAR],
    };
  }

  if (!cars.length && (ASKS_MILES.test(q) || ASKS_ABOUT_MINE.test(q))) return { text: 'You haven’t added your car yet. Add it once, and Homebase works out when each job is due.', source: 'Your cars', actions: [ADD_CAR] };
  if (ASKS_MILES.test(q)) {
    return {
      ...each(cars, (c) => `${aboutMiles(c.car, toDateInput(new Date(now)))} by now, at ${aboutPace(c.car)}. You entered ${milesText(lastReading(c.car).miles)} on ${formatDate(lastReading(c.car).at)}.`.replace(/^a/, 'A')),
      source: 'Your cars',
      actions: [car ? link('Update the mileage', pageOf(car)) : link('Open my cars', '/property/cars')],
    };
  }

  if (ASKS_MISSED.test(q)) {
    if (car && !missed.length) return { title: car.name, text: 'Nothing’s missing. Every job people often forget is on its list.', source: 'Your cars', actions: [link('Open it', pageOf(car))] };
    return {
      title: 'What people forget on a car',
      text: car ? `These aren’t on the list for ${car.name} yet:` : 'Nothing on the dashboard reminds you of most of these:',
      steps: missed.map((job) => `${row(job)}. ${job.why}`),
      source: CAR_SOURCE,
      actions: choose,
    };
  }

  const about = car ? withoutName(question, car) : question;
  if (!ASKS_NEEDS.test(q) || subjectOf(about).some((word) => !WHOLE_CAR.test(word))) return null;
  const listed = withInfo(data.tasks.filter((t) => t.status === 'open' && cars.some((c) => c.id === t.itemId)), now).sort(compareUrgency);
  if (listed.length) {
    return {
      title: car?.name,
      text: 'Soonest first:',
      steps: listed.slice(0, 8).map(({ task, info }) => `${task.name}${car ? '' : ` (${cars.find((c) => c.id === task.itemId)?.name})`}: ${whenDue(info)}`),
      source: 'Your tasks',
      actions: car && missed.length ? [link(`See ${plural(missed.length, 'job')} people often miss`, pageOf(car, '?upkeep=1')), link('Open it', pageOf(car))] : [link('Open my cars', '/property/cars')],
    };
  }
  return {
    title: 'What a car needs',
    text: cars.length ? 'Nothing is on the list yet. These are the usual jobs:' : 'These are the usual jobs. Add your car, and each one gets a date.',
    steps: [...jobs.filter((job) => job.group === 'regular'), ...missed].map(row),
    source: CAR_SOURCE,
    actions: choose,
  };
}
