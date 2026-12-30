import { expect, it } from 'vitest';
import { movedHref } from './moved';

const page = { pathname: '/homebase/settings', search: '?code=1&sb_flow_id=2', hash: '#data' };
const tab = { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', platform: 'iPhone', maxTouchPoints: 5, standalone: false };

it('sends a browser to the same page at the new address, with everything after it', () => {
  expect(movedHref(page, tab, '/domora/', '/homebase/')).toBe('/domora/settings?code=1&sb_flow_id=2#data');
  expect(movedHref({ pathname: '/homebase/', search: '', hash: '' }, tab, '/domora/', '/homebase/')).toBe('/domora/');
});

it('never sends an Apple Home Screen app on, because its home is stored apart', () => {
  expect(movedHref(page, { ...tab, standalone: true }, '/domora/', '/homebase/')).toBeNull();
});

it('does nothing in the build at the new address', () => {
  expect(movedHref(page, tab, '', '/domora/')).toBeNull();
});
