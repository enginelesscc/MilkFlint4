import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { LoginPage } from '@/pages/login';
import { featureById, groupOf } from '@/features';
import { searchPages } from '@/features/search';
import { initializeLanguage, setLanguage } from '@/lib/language';
import { login } from '@/lib/session';
import { UbusError, UbusStatus } from '@/lib/ubus';

vi.mock('@/lib/session', { spy: true });

afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup();
  setLanguage('en');
  localStorage.removeItem('milkflint.language');
});

test('language changes on the login screen preserve input and translate errors, menu and search', async () => {
  setLanguage('en');
  vi.mocked(login).mockRejectedValueOnce(new UbusError('session', 'login', UbusStatus.permissionDenied));
  const screen = await render(<LoginPage reason="expired" />);
  await screen.getByLabelText('Admin password').fill('example');
  await screen.getByRole('button', { name: 'Sign in' }).click();
  await expect.element(screen.getByRole('alert')).toHaveTextContent('Incorrect admin password.');
  await screen.getByRole('combobox', { name: 'Language' }).selectOptions('de');
  expect(document.documentElement.lang).toBe('de');
  expect(localStorage.getItem('milkflint.language')).toBe('de');
  await expect
    .element(screen.getByRole('status'))
    .toHaveTextContent('Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.');
  await expect.element(screen.getByRole('alert')).toHaveTextContent('Das Router-Kennwort ist falsch.');
  await expect.element(screen.getByLabelText('Router-Kennwort')).toHaveValue('example');
  await expect.element(screen.getByRole('button', { name: 'Anmelden' })).toBeVisible();
  expect(featureById('dashboard').title).toBe('\u00dcbersicht');
  expect(groupOf(featureById('wifi'))?.title).toBe('WLAN');
  expect(searchPages('\u00fcbersicht', [featureById('dashboard')], groupOf)[0]?.href).toBe('#/dashboard');
  await screen.getByRole('combobox', { name: 'Sprache' }).selectOptions('en');
  await expect.element(screen.getByRole('button', { name: 'Sign in' })).toBeVisible();
  expect(featureById('dashboard').title).toBe('Home');
});

test('blocked storage still allows browser detection and explicit selection', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['fr', 'de-CH', 'en']);
  const denied = (): never => {
    throw new DOMException('Blocked', 'SecurityError');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
  initializeLanguage();
  const screen = await render(<LoginPage reason="logged-out" />);
  await expect.element(screen.getByRole('combobox', { name: 'Sprache' })).toHaveValue('de');
  await screen.getByRole('combobox', { name: 'Sprache' }).selectOptions('en');
  await expect.element(screen.getByRole('button', { name: 'Sign in' })).toBeVisible();
});
