// Apply ordinary changes without a confirmation timer so a Wi-Fi
// disconnect cannot undo a new password. For firewall changes, keep
// rollback available until nft checks the rules. Revert invalid rules
// before a reload or reboot can make the router unreachable.
import { tr } from '@/lib/i18n';
import { useCallback, useState } from 'react';
import { applyUnchecked, applyWithRollback, type Change, confirm, firewallError, rollback, stage } from '@/lib/api/uci';
import { syncServices } from '@/lib/api/services';
import { errorMessage } from '@/lib/utils';

/** How long rpcd keeps a firewall change's rollback armed while nft checks it. */
const FIREWALL_ROLLBACK_SECONDS = 60;

export type ApplyState =
  | { phase: 'idle' }
  | { phase: 'applying' }
  | { phase: 'done'; nothingChanged: boolean; note?: string | undefined }
  | { phase: 'moved'; url: string }
  | { phase: 'failed'; message: string; saved?: boolean };

/** What nft finds wrong with the firewall config; undefined when it loads, or when the check can't run. */
async function firewallFault(): Promise<string | undefined> {
  try {
    return await firewallError();
  } catch {
    return undefined;
  }
}

export interface ApplyOptions {
  note?: string;
  /** Save data kept outside UCI first. If that fails, leave the form and router settings alone. */
  saveFirst?: () => Promise<unknown>;
  /** Wait for a required service restart before reporting success. */
  afterSave?: () => Promise<void>;
}

export function useApply(onApplied?: () => void): {
  state: ApplyState;
  apply: (changes: readonly Change[], options?: ApplyOptions) => Promise<void>;
  applyAndMove: (changes: readonly Change[], newUrl: string) => Promise<void>;
  reset: () => void;
} {
  const [state, setState] = useState<ApplyState>({ phase: 'idle' });

  const apply = useCallback(
    async (changes: readonly Change[], options?: ApplyOptions): Promise<void> => {
      setState({ phase: 'applying' });
      try {
        if (options?.saveFirst !== undefined) {
          await options.saveFirst();
          if (changes.length === 0) {
            setState({ phase: 'done', nothingChanged: false, note: options.note });
            onApplied?.();
            return;
          }
        }
        // Only roll back a firewall error introduced by this change.
        const checkFirewall = changes.some((c) => c.config === 'firewall') && (await firewallFault()) === undefined;
        await stage(changes);
        const applied = checkFirewall ? await applyWithRollback(FIREWALL_ROLLBACK_SECONDS) : await applyUnchecked();
        if (!applied) {
          const saved = options?.saveFirst !== undefined;
          setState({ phase: 'done', nothingChanged: !saved, note: saved ? options.note : undefined });
          if (saved) onApplied?.();
          return;
        }
        if (checkFirewall) {
          const fault = await firewallFault();
          if (fault !== undefined) {
            await rollback();
            setState({ phase: 'failed', message: tr('The firewall couldn’t load this ({0}), so it was undone.', fault) });
            return;
          }
          await confirm();
        }
        // Only update services once the firewall change is confirmed.
        const failed = await syncServices(changes);
        if (options?.afterSave !== undefined) {
          try {
            await options.afterSave();
          } catch (err) {
            setState({ phase: 'failed', saved: true, message: errorMessage(err) });
            onApplied?.();
            return;
          }
        }
        if (failed !== undefined)
          setState({ phase: 'failed', saved: true, message: tr('{0} could not apply the new settings.', failed) });
        else setState({ phase: 'done', nothingChanged: false, note: options?.note });
        onApplied?.();
      } catch (err) {
        setState({ phase: 'failed', message: errorMessage(err) });
      }
    },
    [onApplied],
  );

  // Changes that move the router (new LAN address): the user continues at
  // the new address.
  const applyAndMove = useCallback(async (changes: readonly Change[], newUrl: string): Promise<void> => {
    try {
      await stage(changes);
      await applyUnchecked();
      setState({ phase: 'moved', url: newUrl });
    } catch (err) {
      setState({ phase: 'failed', message: errorMessage(err) });
    }
  }, []);

  const reset = useCallback(() => {
    setState({ phase: 'idle' });
  }, []);

  return { state, apply, applyAndMove, reset };
}
