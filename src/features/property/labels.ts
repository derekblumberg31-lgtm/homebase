import type { Item, ItemKind, PropertyType, SystemKind } from '../../data/types';

export const PROPERTY_TYPE_LABEL: Record<PropertyType, string> = {
  house: 'House',
  townhouse: 'Townhouse',
  condo: 'Condo',
  apartment: 'Apartment',
  other: 'Home',
};

export const SYSTEM_LABEL: Record<SystemKind, string> = {
  heating: 'Heating',
  cooling: 'Cooling',
  'water-heater': 'Water heater',
  plumbing: 'Plumbing',
  electrical: 'Electrical panel',
  roof: 'Roof',
  windows: 'Windows',
  security: 'Security and alarms',
  other: 'Other system',
};

/** "18 years old, at its usual life of 18" at equality; "past its usual" only when it is older. */
export const systemAgeDetail = (age: number, life: number) => (age > life ? `${age} years old, past its usual ${life}` : `${age} years old, at its usual life of ${life}`);

/** Typical service life in years. */
export const SYSTEM_LIFESPAN: Partial<Record<SystemKind, number>> = {
  heating: 18,
  cooling: 15,
  'water-heater': 10,
  roof: 22,
  windows: 25,
  electrical: 35,
};

/** Keys and cars have pages of their own, so they aren’t kinds to pick for a belonging. */
export type BelongingKind = Exclude<ItemKind, 'key' | 'vehicle'>;
/** In Home Inventory and on the insurance list. Keys and cars have their own pages. */
export const isBelonging = (item: Pick<Item, 'kind'>) => item.kind !== 'key' && item.kind !== 'vehicle';

export const ITEM_KIND_LABEL: Record<BelongingKind, string> = {
  appliance: 'Appliance',
  electronics: 'Electronics',
  furniture: 'Furniture',
  tool: 'Tool',
  other: 'Other',
};
