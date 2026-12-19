import { tr } from '@/lib/i18n';
import type { BurrowInstance } from './api';

// Burrow registers the key on first connect. Only the account and provider
// need to be ready at this point.
export function connectionIssue(tunnel: BurrowInstance): string | undefined {
  switch (tunnel.action_required) {
    case 'login':
      return tr('Sign in to your VPN account to connect.');
    case 'second_factor':
      return tr('Enter the verification code for your VPN account.');
    case 'set_account':
      return tr('This tunnel needs a VPN account.');
    case 'account_unavailable':
      return tr('The VPN account for this tunnel is unavailable.');
    case 'account_change':
      return tr('Finish changing the VPN account before you connect.');
    case 'renew_key':
      return tr('Select “Renew key” to register a new tunnel key.');
    case null:
    case undefined:
    case '':
      return tunnel.runnable === false ? tr('Check the VPN provider and account settings for this tunnel.') : undefined;
    default:
      return tr('Your VPN provider requires another step. Check your account settings.');
  }
}
