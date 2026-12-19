// Read the settings shared by Smart Queue, guest limits and the firewall.
import { useCallback } from 'react';
import { useLoad } from '@/hooks/use-load';
import { type Change, getConfig, type Section } from '@/lib/api/uci';
import { hardwareOffloading, queuesTurnedOff, type WedConfig, wedOffChanges, wedOn } from './wed';

export interface Wed {
  /** the setting is on; false until it's known */
  on: boolean;
  hardware: boolean;
  hasQueues: boolean | undefined;
  /** the changes that turn it off and put back what it turned off, for a page's own save */
  offChanges: (options?: { keepFirewall?: boolean; forShaping?: boolean }) => Change[];
  /** read the settings again, after a save */
  reload: () => void;
}

async function loadWed(): Promise<WedConfig> {
  const [milkflint, sqm, firewall] = await Promise.all([
    getConfig('milkflint').catch((): Section[] => []),
    getConfig('sqm').catch((): Section[] => []),
    getConfig('firewall').catch((): Section[] => []),
  ]);
  return { milkflint, sqm, firewall };
}

/** Whether WED is on, and how to turn it off with a page's save. */
export function useWed(): Wed {
  const { data, reload } = useLoad(loadWed);
  const offChanges = useCallback(
    (options?: { keepFirewall?: boolean; forShaping?: boolean }) => (data === undefined ? [] : wedOffChanges(data, options)),
    [data],
  );
  return {
    on: data !== undefined && wedOn(data.milkflint),
    hardware: data !== undefined && hardwareOffloading(data.firewall),
    hasQueues: data === undefined ? undefined : queuesTurnedOff(data.sqm).length > 0,
    offChanges,
    reload,
  };
}
