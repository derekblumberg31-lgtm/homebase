import type { ComponentType } from 'react';
import { Building, ClipboardCheck, Folder, MessageCircle, Settings, type IconProps } from '../ui/Icons';

/**
 * The five main areas, in one place so the sidebar, the tab bar and the page titles all agree. The app opens on the first.
 * A new area or feature is added here and in routes.tsx; nothing else has to know about it.
 */
export interface Area {
  id: 'tasks' | 'property' | 'assistant' | 'records' | 'settings';
  label: string;
  path: string;
  icon: ComponentType<IconProps>;
  /** What the area is for, in the homeowner's words. */
  summary: string;
}

export const AREAS: Area[] = [
  { id: 'tasks', label: 'Tasks', path: '/tasks', icon: ClipboardCheck, summary: 'Maintenance, repairs and projects' },
  { id: 'property', label: 'Property', path: '/property', icon: Building, summary: 'Rooms, systems, belongings and keys' },
  { id: 'assistant', label: 'Homie', path: '/assistant', icon: MessageCircle, summary: 'Help with fixes, planning and questions' },
  { id: 'records', label: 'Records', path: '/records', icon: Folder, summary: 'Warranties, receipts and service history' },
  { id: 'settings', label: 'Settings', path: '/settings', icon: Settings, summary: 'Household, notifications and your data' },
];

export const PRODUCT = {
  name: 'Homebase',
};
