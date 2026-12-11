import 'virtual:milkflint-themes.css';
import '@/styles.css';
import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, render } from 'vitest-browser-react';
import { TooltipProvider } from '@/components/ui/tooltip';
import type * as Api from '@/features/content-filtering/api';
import { DEFAULT_GLOBAL_CONFIG, defaultProfileConfig } from '@/features/content-filtering/model';
import { ContentFilteringPage } from '@/features/content-filtering/page';

const baseData: Api.ContentFilteringData = {
  global: { ...DEFAULT_GLOBAL_CONFIG },
  profiles: new Map([['devctl_ab12', { ...defaultProfileConfig('devctl_ab12'), enabled: true, preset: 'family' }]]),
  people: [{ id: 'devctl_ab12', name: 'Sam', devices: ['11:22:33:44:55:66'], safeSearch: true, guest: false }],
  milkflint: [{ '.type': 'person', '.name': 'devctl_ab12', name: 'Sam', device: ['11:22:33:44:55:66'], safesearch: '1' }],
  ready: { installed: true, enabled: true, state: 'active', answered: true, intercept: true },
  statsToday: { queries: 1240, blocked: 87 },
  personIps: { devctl_ab12: ['192.168.1.50'] },
  groups: [
    { id: 'social_network', name: 'Social network' },
    { id: 'gaming', name: 'Gaming' },
  ],
  services: [
    { id: 'tiktok', name: 'TikTok', group_id: 'social_network' },
    { id: 'roblox', name: 'Roblox', group_id: 'gaming' },
  ],
  interceptMissingZones: [],
};

const apiMocks = vi.hoisted(() => ({
  saveChangesAndSync: vi.fn(() => Promise.resolve()),
  checkHost: vi.fn((domain: string) =>
    Promise.resolve({
      ok: true,
      domain,
      reason: 'FilteredBlockedService',
      service_name: 'tiktok',
    }),
  ),
  fetchBlockedLog: vi.fn(() =>
    Promise.resolve([
      {
        time: '2026-12-02T07:00:00Z',
        domain: 'tiktok.com',
        client_ip: '192.168.1.50',
        client_name: 'Sam',
        person_id: 'devctl_ab12',
        reason: 'FilteredBlockedService',
        rule: null,
        service_name: 'tiktok',
      },
    ]),
  ),
  quickAllow: vi.fn(() => Promise.resolve()),
  refreshLists: vi.fn(() => Promise.resolve({ updated: 2 })),
}));

vi.mock('@/features/content-filtering/api', async () => {
  const actual = await vi.importActual<typeof Api>('@/features/content-filtering/api');
  return {
    ...actual,
    loadContentFiltering: vi.fn(() =>
      Promise.resolve({
        ...baseData,
        global: { ...baseData.global },
        profiles: new Map(baseData.profiles),
      }),
    ),
    saveChangesAndSync: apiMocks.saveChangesAndSync,
    checkHost: apiMocks.checkHost,
    fetchBlockedLog: apiMocks.fetchBlockedLog,
    quickAllow: apiMocks.quickAllow,
    refreshLists: apiMocks.refreshLists,
  };
});

afterEach(async () => {
  await cleanup();
  vi.clearAllMocks();
});

test('ContentFilteringPage applies presets, checks hosts, edits profiles, and enforces anti-bypass', async () => {
  const screen = await render(
    <TooltipProvider>
      <ContentFilteringPage />
    </TooltipProvider>,
  );

  await expect.element(screen.getByText('Hardware flow & WED offload stay on')).toBeVisible();
  await expect.element(screen.getByText('87')).toBeVisible();

  // Select Family preset and save
  await screen.getByRole('button', { name: /^Family/ }).click();
  await expect.element(screen.getByRole('button', { name: /Save & apply/ })).toBeVisible();
  await screen.getByRole('button', { name: /Save & apply/ }).click();
  await vi.waitFor(() => {
    expect(apiMocks.saveChangesAndSync).toHaveBeenCalledTimes(1);
  });

  // Test domain checker
  await screen.getByLabelText('Domain name').fill('tiktok.com');
  await screen.getByRole('button', { name: 'Test', exact: true }).click();
  await expect.element(screen.getByText('Blocked app')).toBeVisible();

  // Profiles tab & ProfileSheet
  await screen.getByRole('tab', { name: 'Profiles' }).click();
  await expect.element(screen.getByText('Sam')).toBeVisible();
  await screen.getByRole('button', { name: 'Configure filter' }).click();
  await expect.element(screen.getByText('Sam — Content filtering')).toBeVisible();
  await screen.getByRole('button', { name: 'Save profile' }).click();
  await vi.waitFor(() => {
    expect(apiMocks.saveChangesAndSync).toHaveBeenCalledTimes(2);
  });

  // Blocked activity tab & one-click allow
  await screen.getByRole('tab', { name: 'Blocked activity' }).click();
  await expect.element(screen.getByRole('cell', { name: 'tiktok.com' })).toBeVisible();
  await screen.getByRole('button', { name: 'Allow for person' }).click();
  await vi.waitFor(() => {
    expect(apiMocks.quickAllow).toHaveBeenCalledWith('tiktok.com', 'devctl_ab12');
  });

  // Enforcement & lists tab (Phase 2)
  await screen.getByRole('tab', { name: 'Enforcement & lists' }).click();
  await expect.element(screen.getByText(/Block encrypted DNS bypass/)).toBeVisible();
  await expect.element(screen.getByText('Public DoH & proxy bypass')).toBeVisible();
});
