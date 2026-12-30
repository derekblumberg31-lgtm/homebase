import { useMemo, useState } from 'react';
import { useCloud } from '../../cloud/cloudContext';
import { useData, useNow } from '../../data/DataProvider';
import { backupNudge, backupRowCopy, dataSafetyRow, deviceLabel, installMatters, installRowCopy, readDeviceEnv } from '../../lib/dataSafety';
import { clearFlag, readFlag, writeFlag } from '../../lib/deviceFlags';

const KEYS = { install: 'homebase:install-row-dismissed', backup: 'homebase:backup-row-dismissed' } as const;

/**
 * The one thing this device still needs so nothing is lost: a place on the Home Screen, then a backup. Settings opens
 * with it and its tab counts it, so AppShell keeps it here and hands it down. What was hidden is kept in React too, so a
 * row goes away even when storage is blocked.
 */
export function useDeviceNotice() {
  const data = useData();
  const now = useNow();
  const cloud = useCloud();
  const inTab = useMemo(() => installMatters(readDeviceEnv()), []);
  const [hiddenAt, setHiddenAt] = useState(() => ({ install: readFlag(KEYS.install), backup: readFlag(KEYS.backup) }));
  // A synced home has its copy already.
  const nudge = cloud?.coversBackup ? null : backupNudge(data, now, hiddenAt.backup ?? undefined);
  const kind = dataSafetyRow({ installMatters: inTab, installDismissed: hiddenAt.install !== null, nudge });
  if (!kind) return null;

  function set(at: string | null) {
    setHiddenAt((before) => ({ ...before, [kind!]: at }));
    if (at) writeFlag(KEYS[kind!], at);
    else clearFlag(KEYS[kind!]);
  }
  return {
    kind,
    ...(kind === 'install' ? installRowCopy(deviceLabel(readDeviceEnv())) : backupRowCopy(data, nudge!, now)),
    hide: () => set(new Date().toISOString()),
    show: () => set(null),
  };
}

export type DeviceNotice = NonNullable<ReturnType<typeof useDeviceNotice>>;
