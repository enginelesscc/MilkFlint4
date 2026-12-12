// Public DNS providers, as the stock firmware offers them: each with a few
// servers (filtering levels), their plain addresses for static DNS, and
// their encrypted addresses (DNS over HTTPS, TLS and, for some, QUIC).
// Each server says what it blocks and whether it checks DNSSEC: whether it
// refuses a domain whose DNSSEC signature is broken (dnssec-failed.org,
// sigfail.verteiltesysteme.net) instead of answering it.
// No imports from the app, so the tests (ui/tests) load it as it is.

import { tr } from '@/lib/i18n';
export type Proto = 'doh' | 'dot' | 'doq';

export const protoLabels: Record<Proto, string> = {
  get doh(): string {
    return tr('DNS over HTTPS (DoH)');
  },
  get dot(): string {
    return tr('DNS over TLS (DoT)');
  },
  get doq(): string {
    return tr('DNS over QUIC (DoQ)');
  },
};

/** What a server filters out (phishing counts as malware, trackers as ads). */
export type Block = 'malware' | 'adult' | 'ads' | 'social' | 'proxies';

/** For a list in a sentence ("blocks malware, ads and adult content"), so none has an "and" of its own. */
export const blockLabels: Record<Block, string> = {
  malware: 'malware',
  get adult(): string {
    return tr('adult content');
  },
  ads: 'ads',
  get social(): string {
    return tr('social networks');
  },
  proxies: 'proxies',
};

export interface DnsServer {
  name: string;
  description: string;
  blocks: readonly Block[];
  /** it checks DNSSEC signatures (the router doesn't: dnsmasq is built without) */
  dnssec: boolean;
  doh: string;
  dot: string;
  doq?: string;
  v4: readonly string[];
  v6: readonly string[];
}

export interface DnsProvider {
  label: string;
  protos: readonly Proto[];
  servers: readonly DnsServer[];
}

export const providers = {
  cloudflare: {
    label: 'Cloudflare',
    protos: ['doh', 'dot'],
    servers: [
      {
        name: 'Standard',
        get description(): string {
          return tr('No filtering.');
        },
        blocks: [],
        dnssec: true,
        doh: 'https://cloudflare-dns.com/dns-query',
        dot: 'tls://one.one.one.one',
        v4: ['1.1.1.1', '1.0.0.1'],
        v6: ['2606:4700:4700::1111', '2606:4700:4700::1001'],
      },
      {
        get name(): string {
          return tr('Security');
        },
        get description(): string {
          return tr('Blocks known malware and phishing sites.');
        },
        blocks: ['malware'],
        dnssec: true,
        doh: 'https://security.cloudflare-dns.com/dns-query',
        dot: 'tls://security.cloudflare-dns.com',
        v4: ['1.1.1.2', '1.0.0.2'],
        v6: ['2606:4700:4700::1112', '2606:4700:4700::1002'],
      },
      {
        get name(): string {
          return tr('Family');
        },
        get description(): string {
          return tr('Blocks known malware, phishing sites and adult content.');
        },
        blocks: ['malware', 'adult'],
        dnssec: true,
        doh: 'https://family.cloudflare-dns.com/dns-query',
        dot: 'tls://family.cloudflare-dns.com',
        v4: ['1.1.1.3', '1.0.0.3'],
        v6: ['2606:4700:4700::1113', '2606:4700:4700::1003'],
      },
    ],
  },
  google: {
    label: 'Google',
    protos: ['doh', 'dot'],
    servers: [
      {
        get name(): string {
          return tr('Default');
        },
        get description(): string {
          return tr('No filtering.');
        },
        blocks: [],
        dnssec: true,
        doh: 'https://dns.google/dns-query',
        dot: 'tls://dns.google',
        v4: ['8.8.8.8', '8.8.4.4'],
        v6: ['2001:4860:4860::8888', '2001:4860:4860::8844'],
      },
    ],
  },
  quad9: {
    label: 'Quad9',
    protos: ['doh', 'dot'],
    servers: [
      {
        get name(): string {
          return tr('Recommended');
        },
        get description(): string {
          return tr('Blocks malware.');
        },
        blocks: ['malware'],
        dnssec: true,
        doh: 'https://dns.quad9.net/dns-query',
        dot: 'tls://dns.quad9.net',
        v4: ['9.9.9.9', '149.112.112.112'],
        v6: ['2620:fe::fe', '2620:fe::9'],
      },
      {
        get name(): string {
          return tr('Secured with ECS');
        },
        get description(): string {
          return tr(
            'Uses the recommended filters and shares part of your IP address to help content providers select nearby servers.',
          );
        },
        blocks: ['malware'],
        dnssec: true,
        doh: 'https://dns11.quad9.net/dns-query',
        dot: 'tls://dns11.quad9.net',
        v4: ['9.9.9.11', '149.112.112.11'],
        v6: ['2620:fe::11', '2620:fe::fe:11'],
      },
      {
        get name(): string {
          return tr('Unsecured');
        },
        get description(): string {
          return tr('No malware blocking.');
        },
        blocks: [],
        dnssec: true,
        doh: 'https://dns10.quad9.net/dns-query',
        dot: 'tls://dns10.quad9.net',
        v4: ['9.9.9.10', '149.112.112.10'],
        v6: ['2620:fe::10', '2620:fe::fe:10'],
      },
    ],
  },
  adguard: {
    label: 'AdGuard',
    protos: ['doh', 'dot', 'doq'],
    servers: [
      {
        get name(): string {
          return tr('Default');
        },
        get description(): string {
          return tr('Blocks ads and trackers.');
        },
        blocks: ['ads'],
        dnssec: true,
        doh: 'https://dns.adguard-dns.com/dns-query',
        dot: 'tls://dns.adguard-dns.com',
        doq: 'quic://dns.adguard-dns.com',
        v4: ['94.140.14.14', '94.140.15.15'],
        v6: ['2a10:50c0::ad1:ff', '2a10:50c0::ad2:ff'],
      },
      {
        get name(): string {
          return tr('Unfiltered');
        },
        get description(): string {
          return tr('No filtering.');
        },
        blocks: [],
        dnssec: true,
        doh: 'https://unfiltered.adguard-dns.com/dns-query',
        dot: 'tls://unfiltered.adguard-dns.com',
        doq: 'quic://unfiltered.adguard-dns.com',
        v4: ['94.140.14.140', '94.140.14.141'],
        v6: ['2a10:50c0::1:ff', '2a10:50c0::2:ff'],
      },
      {
        get name(): string {
          return tr('Family');
        },
        get description(): string {
          return tr('Blocks ads, trackers and adult content; Safe Search where possible.');
        },
        blocks: ['ads', 'adult'],
        dnssec: true,
        doh: 'https://family.adguard-dns.com/dns-query',
        dot: 'tls://family.adguard-dns.com',
        doq: 'quic://family.adguard-dns.com',
        v4: ['94.140.14.15', '94.140.15.16'],
        v6: ['2a10:50c0::bad1:ff', '2a10:50c0::bad2:ff'],
      },
    ],
  },
  opendns: {
    label: 'OpenDNS',
    protos: ['doh', 'dot'],
    servers: [
      {
        name: 'Standard',
        get description(): string {
          return tr('No filtering.');
        },
        blocks: [],
        dnssec: true,
        doh: 'https://dns.opendns.com/dns-query',
        dot: 'tls://dns.opendns.com',
        v4: ['208.67.222.222', '208.67.220.220'],
        v6: ['2620:119:35::35', '2620:119:53::53'],
      },
      {
        name: 'FamilyShield',
        get description(): string {
          return tr('Blocks adult content, proxies and phishing sites.');
        },
        blocks: ['malware', 'adult', 'proxies'],
        dnssec: true,
        doh: 'https://familyshield.opendns.com/dns-query',
        dot: 'tls://familyshield.opendns.com',
        v4: ['208.67.222.123', '208.67.220.123'],
        v6: ['2620:119:35::123', '2620:119:53::123'],
      },
    ],
  },
  cleanbrowsing: {
    label: 'CleanBrowsing',
    protos: ['doh', 'dot'],
    servers: [
      {
        get name(): string {
          return tr('Security Filter');
        },
        get description(): string {
          return tr('Blocks phishing, spam and malware domains.');
        },
        blocks: ['malware'],
        dnssec: false,
        doh: 'https://doh.cleanbrowsing.org/doh/security-filter/',
        dot: 'tls://security-filter-dns.cleanbrowsing.org',
        v4: ['185.228.168.9', '185.228.169.9'],
        v6: ['2a0d:2a00:1::2', '2a0d:2a00:2::2'],
      },
      {
        get name(): string {
          return tr('Adult Filter');
        },
        get description(): string {
          return tr('Blocks adult sites and enables SafeSearch on Google and Bing.');
        },
        blocks: ['malware', 'adult'],
        dnssec: false,
        doh: 'https://doh.cleanbrowsing.org/doh/adult-filter/',
        dot: 'tls://adult-filter-dns.cleanbrowsing.org',
        v4: ['185.228.168.10', '185.228.169.11'],
        v6: ['2a0d:2a00:1::1', '2a0d:2a00:2::1'],
      },
      {
        get name(): string {
          return tr('Family Filter');
        },
        get description(): string {
          return tr('Adds proxy, VPN and mixed-content sites to the adult content filter.');
        },
        blocks: ['malware', 'adult', 'proxies'],
        dnssec: false,
        doh: 'https://doh.cleanbrowsing.org/doh/family-filter/',
        dot: 'tls://family-filter-dns.cleanbrowsing.org',
        v4: ['185.228.168.168', '185.228.169.168'],
        v6: ['2a0d:2a00:1::', '2a0d:2a00:2::'],
      },
    ],
  },
  controld: {
    label: 'Control D',
    protos: ['doh', 'dot', 'doq'],
    servers: [
      {
        get name(): string {
          return tr('Unfiltered');
        },
        get description(): string {
          return tr('No filtering.');
        },
        blocks: [],
        dnssec: true,
        doh: 'https://freedns.controld.com/p0',
        dot: 'tls://p0.freedns.controld.com',
        doq: 'quic://p0.freedns.controld.com',
        v4: ['76.76.2.0', '76.76.10.0'],
        v6: ['2606:1a40::', '2606:1a40:1::'],
      },
      {
        name: 'Malware',
        get description(): string {
          return tr('Blocks malware.');
        },
        blocks: ['malware'],
        dnssec: true,
        doh: 'https://freedns.controld.com/p1',
        dot: 'tls://p1.freedns.controld.com',
        doq: 'quic://p1.freedns.controld.com',
        v4: ['76.76.2.1', '76.76.10.1'],
        v6: ['2606:1a40::1', '2606:1a40:1::1'],
      },
      {
        get name(): string {
          return tr('Malware + Ads');
        },
        get description(): string {
          return tr('Blocks malware, ads and tracking.');
        },
        blocks: ['malware', 'ads'],
        dnssec: true,
        doh: 'https://freedns.controld.com/p2',
        dot: 'tls://p2.freedns.controld.com',
        doq: 'quic://p2.freedns.controld.com',
        v4: ['76.76.2.2', '76.76.10.2'],
        v6: ['2606:1a40::2', '2606:1a40:1::2'],
      },
      {
        get name(): string {
          return tr('Malware + Ads + Social');
        },
        get description(): string {
          return tr('Blocks malware, ads, tracking and social networks.');
        },
        blocks: ['malware', 'ads', 'social'],
        dnssec: true,
        doh: 'https://freedns.controld.com/p3',
        dot: 'tls://p3.freedns.controld.com',
        doq: 'quic://p3.freedns.controld.com',
        v4: ['76.76.2.3', '76.76.10.3'],
        v6: ['2606:1a40::3', '2606:1a40:1::3'],
      },
      {
        get name(): string {
          return tr('Family');
        },
        get description(): string {
          return tr('Blocks malware, ads, tracking and adult content.');
        },
        blocks: ['malware', 'ads', 'adult'],
        dnssec: true,
        doh: 'https://freedns.controld.com/family',
        dot: 'tls://family.freedns.controld.com',
        doq: 'quic://family.freedns.controld.com',
        v4: ['76.76.2.4', '76.76.10.4'],
        v6: ['2606:1a40::4', '2606:1a40:1::4'],
      },
    ],
  },
} as const satisfies Record<string, DnsProvider>;

export type ProviderId = keyof typeof providers;

export function isProviderId(id: string): id is ProviderId {
  return Object.hasOwn(providers, id);
}

/** The encrypted address of a server for a protocol, if it has one. */
export function urlFor(server: DnsServer, proto: Proto): string | undefined {
  return proto === 'doh' ? server.doh : proto === 'dot' ? server.dot : server.doq;
}

/** What protocol an encrypted DNS address uses, from its scheme (sdns:// stamps: DNSCrypt and others). */
export function protoOf(url: string): Proto | 'sdns' | undefined {
  if (url.startsWith('https://')) return 'doh';
  if (url.startsWith('tls://')) return 'dot';
  if (url.startsWith('quic://')) return 'doq';
  if (url.startsWith('sdns://')) return 'sdns';
  return undefined;
}
