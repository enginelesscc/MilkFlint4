// Signing in: MilkFlint's mark and name, the admin password, and what a new
// or reset router asks for (nothing: it has no password until one is set,
// so anyone on a cable can sign in meanwhile).
import { setLanguage } from '@/lib/language';
import { language, tr, type Language, type Message } from '@/lib/i18n';
import { ArrowRightIcon, LoaderCircleIcon } from 'lucide-react';
import { type ReactElement, type SyntheticEvent, useState } from 'react';
import { Logo, Wordmark } from '@/components/layout/sidebar';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { Button } from '@/components/ui/button';
import { Input, inputClass } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { login } from '@/lib/session';
import { UbusError, UbusStatus, UnreachableError } from '@/lib/ubus';
import { errorMessage } from '@/lib/utils';

export function LoginPage({ reason }: { reason: 'expired' | 'logged-out' | undefined }): ReactElement {
  const [selected, setSelected] = useState<Language>(language);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Message | { detail: string }>();

  const submit = async (event: SyntheticEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await login('root', password);
    } catch (err) {
      // a wrong password is rpcd's answer; uhttpd's own error means rpcd
      // (its session object) isn't there to ask
      if (err instanceof UbusError && err.rpcError !== undefined)
        setError('The sign-in service is unavailable. Try again in a moment.');
      else if (err instanceof UbusError && err.code === UbusStatus.permissionDenied) setError('Incorrect admin password.');
      else if (err instanceof UnreachableError) setError('The router is not responding. Check the connection.');
      else setError({ detail: errorMessage(err) });
      setBusy(false);
    }
  };

  const described = ['password-hint', error === undefined ? undefined : 'login-error'].filter((x) => x !== undefined).join(' ');

  return (
    <div className="grid min-h-dvh place-items-center bg-background px-4 py-10">
      <main className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex items-center gap-3">
          <Logo className="size-10 shrink-0" />
          <div className="flex min-w-0 flex-col gap-1">
            <Wordmark className="text-xl" />
            <span className="text-sm leading-none text-muted-foreground">{tr('Router administration')}</span>
          </div>
        </div>
        <form
          onSubmit={(event) => void submit(event)}
          className="flex flex-col gap-5 rounded-xl border bg-card p-6 text-card-foreground shadow-xs"
        >
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold tracking-tight">{tr('Sign in')}</h1>
            {reason === 'expired' && (
              <p role="status" className="text-sm text-muted-foreground">
                {tr('Your session expired. Sign in again to continue.')}
              </p>
            )}
            {reason === 'logged-out' && <p className="text-sm text-muted-foreground">{tr('You’ve signed out.')}</p>}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="language">{tr('Language')}</Label>
            <select
              id="language"
              autoComplete="language"
              className={inputClass}
              value={selected}
              onChange={(event) => {
                const next = event.currentTarget.value === 'de' ? 'de' : 'en';
                setLanguage(next);
                setSelected(next);
              }}
            >
              <option lang="de" value="de">
                Deutsch
              </option>
              <option lang="en" value="en">
                English
              </option>
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">{tr('Admin password')}</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
              }}
              aria-invalid={error !== undefined}
              aria-describedby={described}
            />
            <p id="password-hint" className="text-xs text-muted-foreground">
              {tr('Use the router’s admin password. This can differ from your Wi-Fi password.')}
            </p>
            {error !== undefined && (
              <p id="login-error" role="alert" className="text-sm font-medium text-destructive">
                {typeof error === 'string' ? tr(error) : error.detail}
              </p>
            )}
          </div>
          <Button type="submit" disabled={busy}>
            {busy ? <LoaderCircleIcon className="animate-spin" /> : <ArrowRightIcon />}
            {tr('Sign in')}
          </Button>
          <div className="border-t pt-4">
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium text-foreground select-none">
                {tr('New router or factory reset?')}
              </summary>
              <p className="mt-2 leading-relaxed">
                {tr(
                  'After a clean installation or factory reset, leave the password blank to sign in. Set a password under Security → Router access before enabling Wi-Fi.',
                )}
              </p>
            </details>
          </div>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 text-sm">
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <a
              href="#/test-bench/join"
              className="inline-flex min-h-6 items-center text-muted-foreground hover:text-foreground hover:underline"
            >
              {tr('Join a test bench')}
            </a>
          </span>
          <ThemeToggle className="w-28" />
        </div>
      </main>
    </div>
  );
}
