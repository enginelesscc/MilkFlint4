// The banIP page's words for banIP's feed catalogue (/etc/banip/banip.feeds,
// banIP 1.9.1): each list grouped by what it holds, said plainly, with its
// chance of blocking something legitimate where that's well known, and the
// presets built from them. Feeds not named here (the page's own, or a
// catalogue newer than this) still show, with banIP's own description.

import { tr } from '@/lib/i18n';
export type Category = 'attackers' | 'networks' | 'compilations' | 'malware' | 'dns' | 'anonymizers' | 'spam' | 'own';

export const CATEGORIES: readonly { id: Category; title: string; text: string }[] = [
  {
    id: 'attackers',
    get title(): string {
      return tr('Attackers and scanners');
    },
    get text(): string {
      return tr('Addresses seen probing for open services and guessing passwords. Blocked as they come in.');
    },
  },
  {
    id: 'networks',
    get title(): string {
      return tr('Hijacked and unused networks');
    },
    get text(): string {
      return tr('Address ranges run by criminals, or not given to anyone, where nothing legitimate lives.');
    },
  },
  {
    id: 'compilations',
    get title(): string {
      return tr('Compilations');
    },
    get text(): string {
      return tr('FireHOL’s lists built from many others, from the safest (level 1) to the widest (level 4).');
    },
  },
  {
    id: 'malware',
    get title(): string {
      return tr('Malware and scams');
    },
    get text(): string {
      return tr('Servers that spread malware or control infected devices: blocked when your devices try to reach them.');
    },
  },
  {
    id: 'dns',
    get title(): string {
      return tr('Other DNS servers');
    },
    get text(): string {
      return tr('Public DNS servers, blocked for your devices so they use the router’s DNS (and its filtering) instead.');
    },
  },
  {
    id: 'anonymizers',
    get title(): string {
      return tr('Tor, proxies, VPNs and data centres');
    },
    get text(): string {
      return tr('Addresses people hide behind. Useful for a server at home; outbound, they block a lot that’s legitimate.');
    },
  },
  {
    id: 'spam',
    get title(): string {
      return tr('Spam senders');
    },
    get text(): string {
      return tr('For a mail server at home: addresses and networks that send spam.');
    },
  },
  {
    id: 'own',
    get title(): string {
      return tr('Your own feeds');
    },
    get text(): string {
      return tr('Lists you added: any web address with one address or network a line.');
    },
  },
];

export type Risk = 'low' | 'some' | 'high';

export interface FeedInfo {
  category: Category;
  text: string;
  /** the chance of blocking something legitimate */
  risk: Risk;
  /** why, when it's more than low */
  riskText?: string;
  /** where a list that needs an Auth-Key (see needsKey) gets one */
  keyFrom?: { name: string; url: string };
}

export const FEED_INFO: Readonly<Record<string, FeedInfo>> = {
  cinsscore: {
    category: 'attackers',
    get text(): string {
      return tr('Addresses CINS Army’s sensors saw attacking, scored by how bad they are.');
    },
    risk: 'low',
  },
  debl: {
    category: 'attackers',
    get text(): string {
      return tr('Addresses fail2ban users reported to blocklist.de for break-in attempts, over the last two days.');
    },
    risk: 'low',
  },
  turris: {
    category: 'attackers',
    get text(): string {
      return tr('Addresses Turris routers’ Sentinel network saw attacking.');
    },
    risk: 'low',
  },
  dshield: {
    category: 'attackers',
    get text(): string {
      return tr('The networks attacking the most, from SANS DShield’s sensors.');
    },
    risk: 'low',
  },
  bruteforceblock: {
    category: 'attackers',
    get text(): string {
      return tr('Addresses guessing SSH passwords, from Bruteforce Blocker.');
    },
    risk: 'low',
  },
  greensnow: {
    category: 'attackers',
    get text(): string {
      return tr('Addresses GreenSnow saw attacking or scanning.');
    },
    risk: 'low',
  },
  binarydefense: {
    category: 'attackers',
    get text(): string {
      return tr('Binary Defense’s list of attacking addresses.');
    },
    risk: 'low',
  },
  etcompromised: {
    category: 'attackers',
    get text(): string {
      return tr('Hosts Emerging Threats knows to be compromised.');
    },
    risk: 'low',
  },
  ipsum: {
    category: 'attackers',
    get text(): string {
      return tr('Addresses on at least three public blocklists at once (IPsum, level 3).');
    },
    risk: 'low',
  },
  threatview: {
    category: 'attackers',
    get text(): string {
      return tr('Threatview’s high-confidence malicious addresses.');
    },
    risk: 'low',
  },
  becyber: {
    category: 'attackers',
    get text(): string {
      return tr('Data-Shield’s large list of malicious addresses.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('A big list, from automated reports.');
    },
  },
  ipthreat: {
    category: 'attackers',
    get text(): string {
      return tr('IPThreat’s hacker and botnet addresses of the last 30 days.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Reports from many users, checked less.');
    },
  },
  ipblackhole: {
    category: 'attackers',
    get text(): string {
      return tr('BlackHole Monster’s daily list of attacking addresses.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Gathered automatically.');
    },
  },
  ipexdbl: {
    category: 'attackers',
    get text(): string {
      return tr('IPEX’s lists, extracted from many public sources.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Gathered automatically from many lists.');
    },
  },
  myip: {
    category: 'attackers',
    get text(): string {
      return tr('myip.ms’s real-time list of addresses of bad bots and crawlers.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Some are crawlers rather than attackers.');
    },
  },
  voip: {
    category: 'attackers',
    get text(): string {
      return tr('Addresses trying fraud on internet phone (SIP) servers, from VoIPBL. For a phone system at home.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Has whole networks as well as addresses.');
    },
  },
  spamhaus: {
    category: 'networks',
    get text(): string {
      return tr('Spamhaus DROP: networks hijacked or run by criminals. Nothing legitimate is there.');
    },
    risk: 'low',
  },
  threat: {
    category: 'networks',
    get text(): string {
      return tr('Emerging Threats’ list of compromised hosts and criminal networks to block.');
    },
    risk: 'low',
  },
  bogon: {
    category: 'networks',
    get text(): string {
      return tr('Address space no one has been given yet, so no real traffic comes from it.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Newly given-out space is blocked until the list catches up; its IPv6 part is large.');
    },
  },
  firehol1: {
    category: 'compilations',
    get text(): string {
      return tr('Level 1: the safest compilation, attacks and networks that are always bad.');
    },
    risk: 'low',
  },
  firehol2: {
    category: 'compilations',
    get text(): string {
      return tr('Level 2: attacks of the last two days, from several lists.');
    },
    risk: 'low',
  },
  firehol3: {
    category: 'compilations',
    get text(): string {
      return tr('Level 3: attacks and malware of the last month.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Older reports, so some addresses have changed hands.');
    },
  },
  firehol4: {
    category: 'compilations',
    get text(): string {
      return tr('Level 4: the widest compilation.');
    },
    risk: 'high',
    get riskText(): string {
      return tr('FireHOL itself says it has false positives.');
    },
  },
  feodo: {
    category: 'malware',
    get text(): string {
      return tr('The servers that control banking malware (Emotet, Dridex and others), from abuse.ch.');
    },
    risk: 'low',
  },
  urlhaus: {
    category: 'malware',
    get text(): string {
      return tr('Servers abuse.ch’s URLhaus saw spreading malware, on web ports.');
    },
    risk: 'low',
    keyFrom: { name: 'abuse.ch', url: 'https://auth.abuse.ch/' },
  },
  urlvir: {
    category: 'malware',
    get text(): string {
      return tr('Hosts serving malware, on web ports.');
    },
    risk: 'low',
  },
  webclient: {
    category: 'malware',
    get text(): string {
      return tr('FireHOL’s list of addresses web browsers should never reach, on web ports.');
    },
    risk: 'low',
  },
  hagezi: {
    category: 'malware',
    get text(): string {
      return tr('Hagezi’s threat addresses (malware, phishing, scams), on web ports.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Shared hosting can put a good site on a listed address.');
    },
  },
  doh: {
    category: 'dns',
    get text(): string {
      return tr('Public encrypted-DNS servers (DNS over HTTPS), on web ports.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Apps that insist on their own DNS stop working until they give up and use the router’s.');
    },
  },
  dns: {
    category: 'dns',
    get text(): string {
      return tr('Public DNS servers, plain and over TLS.');
    },
    risk: 'high',
    get riskText(): string {
      return tr('Devices that have a DNS server written in them (some TVs and speakers) lose their names.');
    },
  },
  tor: {
    category: 'anonymizers',
    get text(): string {
      return tr('Tor’s exit nodes, both ways.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Blocks Tor users reaching you, and Tor for your devices.');
    },
  },
  proxy: {
    category: 'anonymizers',
    get text(): string {
      return tr('Open proxies, both ways.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Proxy addresses change hands often.');
    },
  },
  vpn: {
    category: 'anonymizers',
    get text(): string {
      return tr('VPN providers’ addresses, both ways.');
    },
    risk: 'high',
    get riskText(): string {
      return tr('Your devices can’t use a VPN service, and VPN users can’t reach you.');
    },
  },
  vpndc: {
    category: 'anonymizers',
    get text(): string {
      return tr('Data centre and cloud ranges, both ways.');
    },
    risk: 'high',
    get riskText(): string {
      return tr('Much of the internet’s legitimate services run in data centres: outbound, many sites and apps stop working.');
    },
  },
  uceprotect1: {
    category: 'spam',
    get text(): string {
      return tr('Single addresses that sent spam to UCEPROTECT’s traps.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Meant for mail servers.');
    },
  },
  uceprotect2: {
    category: 'spam',
    get text(): string {
      return tr('Whole networks with too much spam (UCEPROTECT level 2).');
    },
    risk: 'high',
    get riskText(): string {
      return tr('Blocks whole networks, people included.');
    },
  },
  uceprotect3: {
    category: 'spam',
    get text(): string {
      return tr('Whole providers with too much spam (UCEPROTECT level 3).');
    },
    risk: 'high',
    get riskText(): string {
      return tr('Blocks entire providers and their customers.');
    },
  },
  backscatterer: {
    category: 'spam',
    get text(): string {
      return tr('Mail servers that send misdirected bounces.');
    },
    risk: 'some',
    get riskText(): string {
      return tr('Meant for mail servers.');
    },
  },
};

/** banIP's own feeds the page treats apart: countries and networks by number (ASN) */
export const SPECIAL_FEEDS = ['country', 'asn'] as const;

export type PresetId = 'off' | 'recommended' | 'strict' | 'custom';

export interface Preset {
  id: PresetId;
  title: string;
  text: string;
  feeds: readonly string[];
}

const RECOMMENDED = ['cinsscore', 'debl', 'turris', 'spamhaus'];

export const PRESETS: readonly Preset[] = [
  {
    id: 'off',
    get title(): string {
      return tr('Off');
    },
    get text(): string {
      return tr('Nothing blocked. banIP doesn’t run.');
    },
    feeds: [],
  },
  {
    id: 'recommended',
    get title(): string {
      return tr('Recommended');
    },
    get text(): string {
      return tr('Attackers from the most reliable lists, and hijacked networks. Very unlikely to block anything you use.');
    },
    feeds: RECOMMENDED,
  },
  {
    id: 'strict',
    get title(): string {
      return tr('Strict');
    },
    get text(): string {
      return tr(
        'More lists, and malware’s servers blocked for your devices too. A little more chance that something legitimate is blocked.',
      );
    },
    feeds: [
      ...RECOMMENDED,
      'firehol1',
      'dshield',
      'etcompromised',
      'bruteforceblock',
      'ipsum',
      'threatview',
      'threat',
      'feodo',
      'urlvir',
      'webclient',
      'hagezi',
    ],
  },
  {
    id: 'custom',
    get title(): string {
      return tr('Custom');
    },
    get text(): string {
      return tr('Your own choice of lists, countries and networks.');
    },
    feeds: [],
  },
];

export function infoOf(name: string): FeedInfo | undefined {
  return FEED_INFO[name];
}
