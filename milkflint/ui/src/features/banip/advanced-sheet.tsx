// Advanced banIP settings are grouped by task. Only changed options
// are saved. Resetting an option restores banIP's default.
import { tr, trNodes } from '@/lib/i18n';
import {
  CableIcon,
  DownloadIcon,
  LoaderCircleIcon,
  type LucideIcon,
  MailIcon,
  RotateCcwIcon,
  ScrollTextIcon,
  ShieldIcon,
  UploadIcon,
} from 'lucide-react';
import { type ChangeEvent, type ReactElement, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { TabPanel, Tabs } from '@/components/ui/tabs';
import { cn, errorMessage } from '@/lib/utils';
import { Opt } from '../firewall/sheet-parts';
import {
  type BanipConfig,
  customFile,
  getMail,
  importFeeds,
  installPackage,
  type MailAccount,
  type MailSettings,
  saveMail,
  testMail,
} from './api';
import {
  checkValue,
  effective,
  type OptionName,
  type Options,
  OPTIONS,
  type OptionSpec,
  optionChanges,
  type OptionValue,
} from './options';

type TabId = 'general' | 'firewall' | 'logging' | 'downloads' | 'email';
const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  {
    id: 'general',
    get label(): string {
      return tr('General');
    },
    icon: CableIcon,
  },
  { id: 'firewall', label: 'Firewall', icon: ShieldIcon },
  {
    id: 'logging',
    get label(): string {
      return tr('Logging');
    },
    icon: ScrollTextIcon,
  },
  { id: 'downloads', label: 'Downloads', icon: DownloadIcon },
  {
    id: 'email',
    get label(): string {
      return tr('Email');
    },
    icon: MailIcon,
  },
];

interface Def {
  name: OptionName;
  label: string;
  hint: string;
  choices?: readonly { value: string; label: string }[];
  unit?: string;
  /** shown only when this holds */
  when?: (o: Options) => boolean;
  /** what banIP runs with now, from its runtime information */
  now?: (c: BanipConfig) => string | undefined;
  placeholder?: string;
}

const autoOff = (o: Options): boolean => effective(o, 'ban_autodetect') === '0';
const nft = (k: string) => (c: BanipConfig) => c.runtime?.nft[k] ?? undefined;

const FIELDS: Record<TabId, readonly { title: string; fields: readonly Def[] }[]> = {
  general: [
    {
      get title(): string {
        return tr('The internet connection');
      },
      fields: [
        {
          name: 'ban_autodetect',
          get label(): string {
            return tr('Detect interfaces automatically');
          },
          get hint(): string {
            return tr('At startup, banIP detects the default route, network devices and addresses. Enabled by default.');
          },
        },
        {
          name: 'ban_protov4',
          label: 'IPv4',
          get hint(): string {
            return tr('Block over IPv4.');
          },
          when: autoOff,
        },
        {
          name: 'ban_protov6',
          label: 'IPv6',
          get hint(): string {
            return tr('Block over IPv6.');
          },
          when: autoOff,
        },
        {
          name: 'ban_ifv4',
          get label(): string {
            return tr('IPv4 interfaces');
          },
          get hint(): string {
            return tr('Enter the internet-facing interfaces, such as wan.');
          },
          when: autoOff,
          now: (c) => c.runtime?.interfaces.join(' '),
        },
        {
          name: 'ban_ifv6',
          get label(): string {
            return tr('IPv6 interfaces');
          },
          get hint(): string {
            return tr('e.g. wan6.');
          },
          when: autoOff,
        },
        {
          name: 'ban_dev',
          get label(): string {
            return tr('Devices');
          },
          get hint(): string {
            return tr(
              'Select the internet ports or tunnels to filter, such as eth1 or pppoe-wan. Add a VPN tunnel to filter its traffic too.',
            );
          },
          when: autoOff,
          now: (c) => c.runtime?.devices.join(' '),
        },
      ],
    },
    {
      get title(): string {
        return tr('Starting');
      },
      fields: [
        {
          name: 'ban_trigger',
          get label(): string {
            return tr('Start on interface changes');
          },
          get hint(): string {
            return tr(
              'When these interfaces come up, banIP starts or updates its addresses. MilkFlint uses the WAN zone by default.',
            );
          },
          now: (c) => c.runtime?.triggers.join(' '),
        },
        {
          name: 'ban_triggerdelay',
          get label(): string {
            return tr('Wait before starting');
          },
          get hint(): string {
            return tr('Wait after startup or an interface change. The default is 20 seconds.');
          },
          unit: 's',
        },
      ],
    },
  ],
  firewall: [
    {
      get title(): string {
        return tr('Blocked packets');
      },
      fields: [
        {
          name: 'ban_blockpolicy',
          get label(): string {
            return tr('Inbound traffic');
          },
          get hint(): string {
            return tr(
              'Drop silently discards blocked incoming packets. Reject sends an error to the sender. Blocked outbound connections always receive an error.',
            );
          },
          choices: [
            {
              value: 'drop',
              get label(): string {
                return tr('Drop silently');
              },
            },
            {
              value: 'reject',
              get label(): string {
                return tr('Reject');
              },
            },
          ],
        },
        {
          name: 'ban_nftpriority',
          get label(): string {
            return tr('Chain priority');
          },
          get hint(): string {
            return tr(
              'Lower values run earlier. The default of −100 runs banIP before the standard firewall rules at priority 0.',
            );
          },
          now: nft('priority'),
        },
        {
          name: 'ban_allowflag',
          get label(): string {
            return tr('Always let through');
          },
          get hint(): string {
            return tr(
              'These exceptions apply to the router and forwarded traffic. For example, “tcp 22 443” bypasses banIP on both TCP ports. Each protocol applies to every port in this list.',
            );
          },
          placeholder: 'tcp udp 443',
        },
        {
          name: 'ban_vlanallow',
          get label(): string {
            return tr('Allow these networks out');
          },
          get hint(): string {
            return tr('Exclude outgoing traffic from these bridge or VLAN devices, such as br-lan.20, from list checks.');
          },
        },
        {
          name: 'ban_vlanblock',
          get label(): string {
            return tr('Block these networks out');
          },
          get hint(): string {
            return tr('Devices whose traffic to the internet is always refused.');
          },
        },
        {
          name: 'ban_bcp38',
          get label(): string {
            return tr('Drop spoofed sources (BCP38)');
          },
          get hint(): string {
            return tr('Drops packets whose source address can’t come from where they arrived. Off by default.');
          },
        },
      ],
    },
    {
      get title(): string {
        return tr('Flood limits');
      },
      fields: [
        {
          name: 'ban_icmplimit',
          label: 'ICMP',
          get hint(): string {
            return tr(
              'This limit applies to all incoming ICMP traffic. It can also drop ping replies and IPv6 neighbour discovery packets. Enter 0 to disable the limit.',
            );
          },
          unit: '/s',
        },
        {
          name: 'ban_synlimit',
          get label(): string {
            return tr('New TCP connections');
          },
          get hint(): string {
            return tr(
              'MilkFlint leaves this off because the firewall already limits new TCP connections to the router. The banIP default is 10 per second.',
            );
          },
          unit: '/s',
        },
        {
          name: 'ban_udplimit',
          get label(): string {
            return tr('New UDP flows');
          },
          get hint(): string {
            return tr(
              'Disabled by default because this limit also affects WireGuard, gaming and peer-to-peer traffic. The banIP default is 100.',
            );
          },
          unit: '/s',
        },
      ],
    },
    {
      get title(): string {
        return tr('Sets');
      },
      fields: [
        {
          name: 'ban_nftpolicy',
          get label(): string {
            return tr('Set layout');
          },
          get hint(): string {
            return tr('Choose lower memory use or faster lookups. banIP checks the lists when a connection starts.');
          },
          choices: [
            {
              value: 'memory',
              get label(): string {
                return tr('Less memory');
              },
            },
            {
              value: 'performance',
              get label(): string {
                return tr('Faster lookups');
              },
            },
          ],
          now: nft('policy'),
        },
        {
          name: 'ban_splitsize',
          get label(): string {
            return tr('Entries per batch');
          },
          get hint(): string {
            return tr(
              'Load large lists in batches to reduce memory use. Smaller batches take longer. Use at least 512 entries or enter 0 to load the entire list at once.',
            );
          },
          get unit(): string {
            return tr('entries');
          },
        },
        {
          name: 'ban_nftretry',
          get label(): string {
            return tr('Load attempts');
          },
          get hint(): string {
            return tr('Number of attempts to load each list into the firewall. The default is 3.');
          },
        },
        {
          name: 'ban_cores',
          get label(): string {
            return tr('Parallel downloads');
          },
          get hint(): string {
            return tr(
              'By default, banIP downloads one list per CPU core at a time. It uses fewer parallel downloads when memory is low.',
            );
          },
        },
      ],
    },
  ],
  logging: [
    {
      get title(): string {
        return tr('Counting and logging');
      },
      fields: [
        {
          name: 'ban_nftcount',
          get label(): string {
            return tr('Count hits');
          },
          get hint(): string {
            return tr(
              'Count blocked packets per rule and list entry for the Activity tab. Counters use extra memory, which the estimate includes.',
            );
          },
        },
        {
          name: 'ban_logprerouting',
          get label(): string {
            return tr('Log packets dropped by flood limits');
          },
          get hint(): string {
            return tr('Log packets dropped by flood limits before the list checks.');
          },
        },
        {
          name: 'ban_nftloglevel',
          get label(): string {
            return tr('Log level');
          },
          get hint(): string {
            return tr('The system log level of banIP’s firewall lines. Warn by default.');
          },
          choices: ['emerg', 'alert', 'crit', 'err', 'warn', 'notice', 'info', 'debug'].map((v) => ({ value: v, label: v })),
        },
        {
          name: 'ban_logratelimit',
          get label(): string {
            return tr('Log messages per second');
          },
          get hint(): string {
            return tr('Limit firewall log messages across all banIP rules. The default is 10 per second. Enter 0 for no limit.');
          },
        },
        {
          name: 'ban_logburstlimit',
          label: 'Burst',
          get hint(): string {
            return tr('Allow this many extra messages in a short burst. The default is 5.');
          },
        },
        {
          name: 'ban_debug',
          get label(): string {
            return tr('Debug log');
          },
          get hint(): string {
            return tr('Record details for troubleshooting in the system log.');
          },
        },
      ],
    },
    {
      get title(): string {
        return tr('The log monitor');
      },
      fields: [
        {
          name: 'ban_loglimit',
          get label(): string {
            return tr('Log lines per email');
          },
          get hint(): string {
            return tr(
              'Set the number of log lines to include in each email. Enter 0 to stop monitoring the system log for failed sign-ins.',
            );
          },
        },
        {
          name: 'ban_logcount',
          get label(): string {
            return tr('Failures before a block');
          },
          get hint(): string {
            return tr('Block an address after this many failed sign-ins. The default is 1.');
          },
        },
        {
          name: 'ban_nftexpiry',
          get label(): string {
            return tr('Block duration');
          },
          get hint(): string {
            return tr(
              'Enter a duration such as 2h, 1d or 1h30m. Temporary blocks are never written to the blocklist file. Leave blank for permanent blocks.',
            );
          },
          get placeholder(): string {
            return tr('Permanent');
          },
        },
        {
          name: 'ban_autoblocklist',
          get label(): string {
            return tr('Save addresses to the blocklist');
          },
          get hint(): string {
            return tr('Permanent blocks are also saved in the blocklist file.');
          },
        },
        {
          name: 'ban_autoblocksubnet',
          get label(): string {
            return tr('Block their whole network');
          },
          get hint(): string {
            return tr('Look up the network that owns the address using RDAP and block the entire network. Disabled by default.');
          },
        },
        {
          name: 'ban_logreadfile',
          get label(): string {
            return tr('Read this file instead');
          },
          get hint(): string {
            return tr('A log file to watch rather than the system log (syslog-ng and the like).');
          },
          placeholder: '/var/log/messages',
        },
        {
          name: 'ban_remotelog',
          get label(): string {
            return tr('Take reports from other devices');
          },
          get hint(): string {
            return tr(
              'Other devices at home can report an address to block through banIP’s page at /cgi-bin/banip, with the token below.',
            );
          },
        },
        {
          name: 'ban_remotetoken',
          label: 'Token',
          get hint(): string {
            return tr('Use 3 to 20 letters, digits, dots or colons. Requests must include <token>=<address>.');
          },
          when: (o) => effective(o, 'ban_remotelog') === '1',
        },
      ],
    },
  ],
  downloads: [
    {
      get title(): string {
        return tr('Fetching');
      },
      fields: [
        {
          name: 'ban_fetchcmd',
          get label(): string {
            return tr('Download with');
          },
          get hint(): string {
            return tr(
              'uclient-fetch is in the firmware. curl and wget download only lists that changed (ETag) and try again on errors, once installed.',
            );
          },
          choices: [
            { value: 'uclient-fetch', label: 'uclient-fetch' },
            { value: 'curl', label: 'curl' },
            { value: 'wget', label: 'wget' },
          ],
          now: (c) => c.runtime?.system.fetch ?? undefined,
        },
        {
          name: 'ban_fetchparm',
          get label(): string {
            return tr('Download options');
          },
          get hint(): string {
            return tr('Override the download tool’s default options. Put the output option (-o or -O) last.');
          },
        },
        {
          name: 'ban_fetchretry',
          get label(): string {
            return tr('Attempts');
          },
          get hint(): string {
            return tr('Number of download attempts per list. The default is 5. This setting does not affect uclient-fetch.');
          },
        },
        {
          name: 'ban_fetchinsecure',
          get label(): string {
            return tr('Skip certificate checks');
          },
          get hint(): string {
            return tr(
              'Skipping certificate checks can let someone tamper with downloaded lists. Leave this option off to verify the server.',
            );
          },
        },
        {
          name: 'ban_resolver',
          get label(): string {
            return tr('DNS server for names');
          },
          get hint(): string {
            return tr('Resolve domain names in your lists using the router’s DNS settings or a server you specify.');
          },
          get placeholder(): string {
            return tr('the router’s');
          },
        },
      ],
    },
    {
      get title(): string {
        return tr('Processing');
      },
      fields: [
        {
          name: 'ban_deduplicate',
          get label(): string {
            return tr('Remove duplicates');
          },
          get hint(): string {
            return tr('Keep each address in the first list that contains it to save memory. Enabled by default.');
          },
        },
        {
          name: 'ban_feedcomplete',
          get label(): string {
            return tr('Keep whole');
          },
          get hint(): string {
            return tr('Keep all entries in these lists, including duplicates.');
          },
        },
        {
          name: 'ban_nicelimit',
          get label(): string {
            return tr('CPU priority');
          },
          get hint(): string {
            return tr('Process priority ranges from −20 (highest) to 19 (lowest). The default is 0.');
          },
        },
        {
          name: 'ban_filelimit',
          get label(): string {
            return tr('Open files');
          },
          get hint(): string {
            return tr('The default is 1024 open files. Increase this limit if you load many lists in batches.');
          },
        },
        {
          name: 'ban_basedir',
          get label(): string {
            return tr('Working directory');
          },
          get hint(): string {
            return tr('In memory (/tmp) by default.');
          },
        },
        {
          name: 'ban_backupdir',
          get label(): string {
            return tr('Backups');
          },
          get hint(): string {
            return tr(
              'banIP uses the last saved copy if a download fails. The default folder, /tmp/banIP-backup, is cleared on reboot.',
            );
          },
        },
        {
          name: 'ban_reportdir',
          get label(): string {
            return tr('Reports');
          },
          hint: '/tmp/banIP-report by default.',
        },
        {
          name: 'ban_errordir',
          get label(): string {
            return tr('Errors');
          },
          get hint(): string {
            return tr('Save failed lists here for troubleshooting. The default folder is /tmp/banIP-error.');
          },
        },
      ],
    },
  ],
  email: [
    {
      get title(): string {
        return tr('Email notifications');
      },
      fields: [
        {
          name: 'ban_mailnotification',
          get label(): string {
            return tr('Mail after every update');
          },
          get hint(): string {
            return tr('Includes status, reports and logs.');
          },
        },
        {
          name: 'ban_mailreceiver',
          get label(): string {
            return tr('To');
          },
          get hint(): string {
            return tr('Email address for notifications.');
          },
          placeholder: 'you@example.com',
        },
        {
          name: 'ban_mailsender',
          get label(): string {
            return tr('From');
          },
          hint: 'no-reply@banIP by default.',
        },
        {
          name: 'ban_mailtopic',
          get label(): string {
            return tr('Subject');
          },
          get hint(): string {
            return tr('“banIP notification” by default.');
          },
        },
        {
          name: 'ban_mailprofile',
          get label(): string {
            return tr('msmtp account');
          },
          get hint(): string {
            return tr('The default msmtp account is ban_notify. You can configure it below.');
          },
        },
      ],
    },
  ],
};

const DEFAULT = '__default';

/** A list as words: typed freely, kept as the words it holds. */
function ListInput({
  id,
  value,
  invalid,
  onChange,
}: {
  id: string;
  value: readonly string[];
  invalid: boolean;
  onChange: (v: string[]) => void;
}): ReactElement {
  const [text, setText] = useState(value.join(' '));
  return (
    <Input
      id={id}
      value={text}
      spellCheck={false}
      className="font-mono text-xs"
      placeholder={tr('none')}
      aria-invalid={invalid}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split(/[\s,]+/).filter((w) => w !== ''));
      }}
    />
  );
}

function Row({
  def,
  o,
  saved,
  c,
  set,
  error,
}: {
  def: Def;
  o: Options;
  saved: Options;
  c: BanipConfig;
  set: (n: OptionName, v: OptionValue) => void;
  error: string | undefined;
}): ReactElement | null {
  const id = useId();
  if (def.when !== undefined && !def.when(o)) return null;
  const spec: OptionSpec = OPTIONS[def.name];
  const value = o[def.name] ?? null;
  const shown = effective(o, def.name);
  const changed = JSON.stringify(value ?? null) !== JSON.stringify(saved[def.name] ?? null);
  const now = def.now?.(c);
  const reset =
    value !== null && !(typeof value !== 'string' && value.length === 0) ? (
      <Button
        size="sm"
        variant="ghost"
        className="h-6 px-1.5 text-xs text-muted-foreground"
        onClick={() => {
          set(def.name, null);
        }}
      >
        <RotateCcwIcon className="size-3" /> {tr('Default')}
      </Button>
    ) : null;
  let control: ReactNode;
  if (spec.type === 'bool') {
    control = (
      <Switch
        id={id}
        checked={shown === '1'}
        onCheckedChange={(v) => {
          set(def.name, v ? '1' : '0');
        }}
      />
    );
  } else if (def.choices !== undefined) {
    control = (
      <Select
        value={value === null ? DEFAULT : (value as string)}
        onValueChange={(v) => {
          set(def.name, v === DEFAULT ? null : v);
        }}
      >
        <SelectTrigger id={id} className="w-full sm:w-64">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={DEFAULT}>
            {tr('Default')}
            {spec.default !== undefined ? ` (${def.choices.find((x) => x.value === spec.default)?.label ?? spec.default})` : ''}
          </SelectItem>
          {def.choices.map((x) => (
            <SelectItem key={x.value} value={x.value}>
              {x.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  } else if (spec.type === 'list') {
    control = (
      <ListInput
        id={id}
        value={typeof shown === 'string' ? [] : shown}
        invalid={error !== undefined}
        onChange={(words) => {
          set(def.name, words);
        }}
      />
    );
  } else {
    control = (
      <div className="flex items-center gap-2">
        <Input
          id={id}
          value={typeof value === 'string' ? value : ''}
          placeholder={def.placeholder ?? spec.default ?? ''}
          spellCheck={false}
          inputMode={spec.type === 'int' ? 'numeric' : undefined}
          className={cn(spec.type === 'int' ? 'w-32' : 'w-full', spec.type !== 'int' && 'font-mono text-xs')}
          aria-invalid={error !== undefined}
          onChange={(e) => {
            set(def.name, e.target.value === '' ? null : e.target.value);
          }}
        />
        {def.unit !== undefined && <span className="text-xs text-muted-foreground">{def.unit}</span>}
      </div>
    );
  }
  return (
    <div className={cn('grid gap-1.5', spec.type === 'bool' && 'grid-cols-[1fr_auto] items-start gap-x-3')}>
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
        <label htmlFor={id}>{def.label}</label>
        <Opt>{def.name}</Opt>
        {changed && (
          <span className="flex items-center gap-1 text-xs font-medium text-primary">
            <span className="size-1.5 rounded-full bg-primary" />
            {tr('changed')}
          </span>
        )}
        {reset}
      </div>
      {spec.type === 'bool' ? <div className="row-span-2 pt-0.5">{control}</div> : control}
      {error !== undefined && <p className="text-xs text-destructive">{error}</p>}
      <p className={cn('text-xs text-muted-foreground', spec.type === 'bool' && 'col-start-1')}>
        {def.hint}
        {now !== undefined && now !== '' && (
          <span>
            {' '}
            {tr('Now:')} <span className="font-mono">{now}</span>.
          </span>
        )}
      </p>
    </div>
  );
}

const ERR: Record<string, string> = {
  get range(): string {
    return tr('Out of range.');
  },
  get format(): string {
    return tr('Not in the right form.');
  },
  get value(): string {
    return tr('Not one of the choices.');
  },
  get item(): string {
    return tr('An entry isn’t in the right form.');
  },
  get feed(): string {
    return tr('A list that isn’t in the catalogue.');
  },
  get duplicate(): string {
    return tr('Remove the duplicate entry.');
  },
  get regex(): string {
    return tr('Not a valid pattern.');
  },
  path: 'A full path, from /.',
  get bool(): string {
    return tr('On or off.');
  },
};

function LogTerms({ o, set }: { o: Options; set: (n: OptionName, v: OptionValue) => void }): ReactElement {
  const terms = effective(o, 'ban_logterm') as readonly string[];
  const [t, setT] = useState('');
  const presets = [
    { value: 'Exit before auth from', label: 'SSH (dropbear)' },
    { value: 'luci: failed login', label: tr('Router web login') },
    { value: 'error: maximum authentication attempts exceeded', label: 'SSH (OpenSSH)' },
    { value: 'sshd.*Connection closed by.*\\[preauth\\]', label: tr('SSH closed (OpenSSH)') },
    { value: 'SecurityEvent=\\"InvalidAccountID\\".*RemoteAddress=', label: 'Asterisk' },
    { value: 'TLS Error: could not determine wrapping from \\[AF_INET\\]', label: 'OpenVPN' },
    { value: 'AdGuardHome.*\\[error\\].*/control/login: from ip', label: 'AdGuard Home' },
    { value: 'received a suspicious remote IP', label: tr('Reports from other devices') },
  ];
  const err = checkValue('ban_logterm', [...terms, ...(t === '' ? [] : [t])]);
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center gap-2 text-sm font-medium">
        <span>{tr('Failed login patterns')}</span>
        <Opt>ban_logterm</Opt>
      </div>
      <ul className="flex flex-col gap-1">
        {terms.map((x) => (
          <li key={x} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-mono text-xs">{x}</span>
            <span className="text-xs text-muted-foreground">{presets.find((p) => p.value === x)?.label}</span>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs"
              onClick={() => {
                set(
                  'ban_logterm',
                  terms.filter((y) => y !== x),
                );
              }}
            >
              {tr('Remove')}
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-1">
        {presets
          .filter((p) => !terms.includes(p.value))
          .map((p) => (
            <Button
              key={p.value}
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => {
                set('ban_logterm', [...terms, p.value]);
              }}
            >
              + {p.label}
            </Button>
          ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (t !== '' && err === null) {
            set('ban_logterm', [...terms, t]);
            setT('');
          }
        }}
      >
        <Input
          aria-label={tr('Custom pattern')}
          value={t}
          placeholder={tr('Custom pattern')}
          className="font-mono text-xs"
          onChange={(e) => {
            setT(e.target.value);
          }}
        />
        <Button type="submit" variant="outline" disabled={t === '' || err !== null}>
          {tr('Add')}
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        {tr(
          'Use regular expressions to match log messages. banIP reads the last IP address on each line. Prefix a pattern with “first:” to use the first address.',
        )}
      </p>
    </div>
  );
}

function CustomFile({ c, onChanged }: { c: BanipConfig; onChanged: () => void }): ReactElement {
  const [busy, setBusy] = useState<string>();
  const [note, setNote] = useState<string>();
  const file = useRef<HTMLInputElement>(null);
  const own = (c.catalogue ?? []).filter((f) => f.own);
  const run = (what: string, fn: () => Promise<unknown>, done: string): void => {
    setBusy(what);
    setNote(undefined);
    fn().then(
      () => {
        setBusy(undefined);
        setNote(done);
        onChanged();
      },
      (err: unknown) => {
        setBusy(undefined);
        setNote(errorMessage(err));
      },
    );
  };
  const exportOwn = (): void => {
    const o: Record<string, unknown> = {};
    for (const f of own)
      o[f.name] = {
        url_4: f.url_4 ?? undefined,
        url_6: f.url_6 ?? undefined,
        rule: f.rule,
        chain: f.chain,
        descr: f.descr,
        flag: f.flag ?? undefined,
      };
    const url = URL.createObjectURL(new Blob([JSON.stringify(o, null, '\t')], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'banip.custom.feeds.json';
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <section className="flex flex-col gap-3 border-t pt-5">
      <h3 className="text-sm font-semibold">{tr('Custom list file')}</h3>
      <p className="text-xs text-muted-foreground">
        {trNodes(
          'MilkFlint combines your custom lists with the banIP catalogue in /etc/banip/banip.custom.feeds and refreshes the catalogue after upgrades. {0}',
          c.custom?.state === 'edited'
            ? tr(
                'The custom list file was edited outside MilkFlint. Import those changes to edit the lists here, or restore the default catalogue.',
              )
            : own.length === 0
              ? tr('No custom lists.')
              : tr('Custom lists: {0}.', own.map((f) => f.name).join(', ')),
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        {c.custom?.state === 'edited' && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy !== undefined}
            onClick={() => {
              run(
                'adopt',
                () => customFile('adopt'),
                tr('Imported the entries that differ from the default catalogue as custom lists.'),
              );
            }}
          >
            {busy === 'adopt' && <LoaderCircleIcon className="animate-spin" />}
            {tr('Import changes')}
          </Button>
        )}
        <Button size="sm" variant="outline" disabled={own.length === 0} onClick={exportOwn}>
          <DownloadIcon /> {tr('Export your lists')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy !== undefined || c.custom?.state === 'edited'}
          onClick={() => file.current?.click()}
        >
          <UploadIcon /> {tr('Import lists')}
        </Button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            const f = e.target.files?.[0];
            if (f !== undefined)
              void f.text().then((x) => {
                run('import', () => importFeeds(x), tr('Imported.'));
              });
            e.target.value = '';
          }}
        />
        {(own.length > 0 || c.custom?.state === 'edited') && (
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive"
            disabled={busy !== undefined}
            onClick={() => {
              run('reset', () => customFile('reset'), tr('Back to banIP’s own catalogue.'));
            }}
          >
            {tr('Back to banIP’s catalogue')}
          </Button>
        )}
      </div>
      {note !== undefined && <p className="text-xs text-muted-foreground">{note}</p>}
    </section>
  );
}

function MailAccountForm({ c, onChanged }: { c: BanipConfig; onChanged: () => void }): ReactElement {
  const [m, setM] = useState<MailAccount>();
  const [f, setF] = useState<MailSettings>({ host: '', port: 587, tls: 'starttls', user: '', password: '', from: '' });
  const [busy, setBusy] = useState<string>();
  const [note, setNote] = useState<string>();
  const installed = c.tools?.msmtp === true;
  const install = c.install;
  useEffect(() => {
    if (!installed) return;
    getMail().then(
      (x) => {
        setM(x);
        setF({
          host: x.host ?? '',
          port: x.port ?? 587,
          tls: x.tls ?? 'starttls',
          user: x.user ?? '',
          password: '',
          from: x.from ?? '',
        });
      },
      () => undefined,
    );
  }, [installed]);
  const run = (what: string, fn: () => Promise<unknown>, done: string): void => {
    setBusy(what);
    setNote(undefined);
    fn().then(
      () => {
        setBusy(undefined);
        setNote(done);
        onChanged();
      },
      (err: unknown) => {
        setBusy(undefined);
        setNote(errorMessage(err));
      },
    );
  };
  if (!installed) {
    return (
      <section className="flex flex-col gap-3 border-t pt-5">
        <h3 className="text-sm font-semibold">{tr('Sending them')}</h3>
        <p className="text-xs text-muted-foreground">
          {tr('Email notifications need msmtp. The router needs internet access to install it from OpenWrt.')}
        </p>
        {install?.package === 'msmtp' && install.busy ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircleIcon className="size-4 animate-spin" /> {tr('Installing msmtp…')}
          </p>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="w-fit"
            disabled={busy !== undefined}
            onClick={() => {
              run('install', () => installPackage('msmtp'), tr('Installing…'));
            }}
          >
            <DownloadIcon /> {tr('Install msmtp')}
          </Button>
        )}
        {install?.package === 'msmtp' && install.ok === false && (
          <p className="text-xs text-destructive">
            {trNodes('Installation failed. {0}', install.log?.split('\n').slice(-2).join(' '))}
          </p>
        )}
        {note !== undefined && <p className="text-xs text-muted-foreground">{note}</p>}
      </section>
    );
  }
  const bad =
    f.host === '' || !/^[A-Za-z0-9.-]+$/.test(f.host) || f.port < 1 || f.port > 65535 || !/^[^@\s]+@[^@\s]+$/.test(f.from);
  const input = (
    k: keyof MailSettings,
    label: string,
    props: Partial<{ type: string; placeholder: string; mono: boolean }> = {},
  ): ReactElement => (
    <label className="grid gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <Input
        type={props.type ?? 'text'}
        value={String(f[k])}
        placeholder={props.placeholder}
        className={cn(props.mono === true && 'font-mono text-xs')}
        autoComplete={k === 'password' ? 'new-password' : 'off'}
        onChange={(e) => {
          const n = Number(e.target.value);
          setF({ ...f, [k]: k === 'port' ? (Number.isNaN(n) ? 0 : n) : e.target.value });
        }}
      />
    </label>
  );
  return (
    <section className="flex flex-col gap-3 border-t pt-5">
      <h3 className="text-sm font-semibold">{tr('Sending them')}</h3>
      <p className="text-xs text-muted-foreground">
        {trNodes(
          'The mail server msmtp sends through, as the account {0} in /etc/msmtprc (only root can read it).{1}',
          m?.profile ?? 'ban_notify',
          m?.elsewhere === true ? tr('An account with this name already exists in the file. The new entry will follow it.') : '',
        )}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {input('host', 'Server', { placeholder: 'smtp.example.com', mono: true })}
        {input('port', 'Port', { type: 'number' })}
        <div className="grid gap-1 text-sm">
          <span id="banip-mail-tls" className="font-medium">
            {tr('Encryption')}
          </span>
          <Select
            value={f.tls}
            onValueChange={(v) => {
              setF({ ...f, tls: v as MailSettings['tls'] });
            }}
          >
            <SelectTrigger aria-labelledby="banip-mail-tls">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="starttls">{tr('STARTTLS (port 587)')}</SelectItem>
              <SelectItem value="tls">{tr('TLS (port 465)')}</SelectItem>
              <SelectItem value="off">{tr('None')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {input('from', tr('Sent as'), { placeholder: 'router@example.com', mono: true })}
        {input('user', tr('User name'))}
        {input('password', m?.password === true ? tr('Password (kept if empty)') : tr('Password'), { type: 'password' })}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy !== undefined || bad}
          onClick={() => {
            run('save', () => saveMail(f), tr('Saved.'));
          }}
        >
          {busy === 'save' && <LoaderCircleIcon className="animate-spin" />}
          {tr('Save the account')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy !== undefined}
          onClick={() => {
            run('test', testMail, tr('The test email will be sent within a minute. Check the system log for the result.'));
          }}
        >
          {tr('Send a test mail')}
        </Button>
      </div>
      {note !== undefined && <p className="text-xs text-muted-foreground">{note}</p>}
    </section>
  );
}

const tabOf = (name: OptionName): TabId => {
  for (const [tab, groups] of Object.entries(FIELDS) as [TabId, (typeof FIELDS)[TabId]][])
    if (groups.some((g) => g.fields.some((f) => f.name === name))) return tab;
  return name === 'ban_logterm' ? 'logging' : 'general';
};

export function AdvancedSheet({
  c,
  onClose,
  onSave,
  onChanged,
}: {
  c: BanipConfig;
  onClose: () => void;
  onSave: (changes: Options) => void;
  onChanged: () => void;
}): ReactElement {
  const id = useId();
  const names = [...Object.values(FIELDS).flatMap((g) => g.flatMap((x) => x.fields.map((f) => f.name))), 'ban_logterm' as const];
  const saved: Options = {};
  for (const n of names) saved[n] = c.options?.[n] ?? null;
  const [o, setO] = useState<Options>(saved);
  const [tab, setTab] = useState<TabId>('general');
  const set = (n: OptionName, v: OptionValue): void => {
    setO((x) => ({ ...x, [n]: v }));
  };
  const feeds = new Set((c.catalogue ?? []).map((f) => f.name));
  const errors: Partial<Record<OptionName, string>> = {};
  for (const n of names) {
    const e = checkValue(n, o[n] ?? null, { feeds });
    if (e !== null) errors[n] = ERR[e] ?? e;
  }
  const split = Number(effective(o, 'ban_splitsize'));
  if (split > 0 && split < 512) errors.ban_splitsize = tr('Enter 0 or a value of at least 512.');
  const wrong = new Set(Object.keys(errors).map((k) => tabOf(k as OptionName)));
  const changes = optionChanges(saved, o);
  const count = Object.keys(changes).length;
  const invalid = Object.keys(errors).length > 0;
  return (
    <Sheet
      open
      onOpenChange={(x) => {
        if (!x) onClose();
      }}
    >
      <SheetContent aria-describedby={`${id}-desc`} className="sm:max-w-2xl">
        <div className="pt-4">
          <div className="px-6">
            <SheetTitle className="pr-8">{tr('Advanced banIP settings')}</SheetTitle>
            <SheetDescription id={`${id}-desc`} className="mt-0.5 text-xs">
              {tr('Only edited settings are saved. Most changes briefly restart banIP.')}
            </SheetDescription>
          </div>
          <Tabs
            label={tr('Settings')}
            prefix="banip-adv"
            value={tab}
            onChange={setTab}
            className="mt-3 px-6"
            items={TABS.map((t) => ({
              id: t.id,
              label: (
                <span className="flex items-center gap-1.5">
                  <t.icon className="size-3.5" aria-hidden="true" />
                  {t.label}
                  {wrong.has(t.id) && (
                    <>
                      <span className="size-1.5 rounded-full bg-destructive" aria-hidden="true" />
                      <span className="sr-only">{tr('(has a problem)')}</span>
                    </>
                  )}
                </span>
              ),
            }))}
          />
        </div>
        <div className="flex-1 overflow-y-auto">
          {/* each tab's content only while it's shown: the Email tab asks the router for its account as it opens */}
          {TABS.map((t) => (
            <TabPanel key={t.id} prefix="banip-adv" id={t.id} value={tab} className="flex flex-col gap-6 px-6 py-5">
              {tab === t.id && (
                <>
                  {t.id === 'general' && c.runtime !== null && c.runtime !== undefined && (
                    <p className="text-xs text-muted-foreground">
                      {trNodes(
                        'Network devices: {0} ({1}){2}. Firewall: {3}. System: {4} CPU cores, {5}.',
                        c.runtime.devices.length > 0 ? c.runtime.devices.join(', ') : tr('no device'),
                        c.runtime.interfaces.length > 0 ? c.runtime.interfaces.join(', ') : tr('no interface'),
                        c.runtime.uplink.length > 0 ? tr(', addresses {0}', c.runtime.uplink.join(', ')) : '',
                        c.runtime.counts !== null && c.runtime.counts !== undefined
                          ? tr(
                              '{0} chains, {1} sets and {2} rules',
                              String(c.runtime.counts.chains),
                              String(c.runtime.counts.sets),
                              String(c.runtime.counts.rules),
                            )
                          : tr('nothing loaded'),
                        String(c.runtime.system.cores),
                        c.runtime.system.fetch ?? tr('no download tool'),
                      )}
                    </p>
                  )}
                  {FIELDS[t.id].map((g) => (
                    <section key={g.title} className="flex flex-col gap-4">
                      <h3 className="text-sm font-semibold">{g.title}</h3>
                      {g.fields.map((d) => (
                        <Row key={d.name} def={d} o={o} saved={saved} c={c} set={set} error={errors[d.name]} />
                      ))}
                      {g.title === 'The log monitor' && <LogTerms o={o} set={set} />}
                    </section>
                  ))}
                  {t.id === 'firewall' && (c.managed?.ports.length ?? 0) > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {trNodes(
                        'The WireGuard exception under Protection also allows UDP traffic to these router ports: {0}.',
                        c.managed?.ports.join(', '),
                      )}
                    </p>
                  )}
                  {t.id === 'downloads' && <CustomFile c={c} onChanged={onChanged} />}
                  {t.id === 'email' && <MailAccountForm c={c} onChanged={onChanged} />}
                </>
              )}
            </TabPanel>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 border-t px-6 py-3">
          <p className="text-xs text-muted-foreground">
            {invalid
              ? tr('Correct the highlighted settings before saving.')
              : count === 0
                ? tr('No changes yet.')
                : tr(count === 1 ? '{0} option to change.' : '{0} options to change.', String(count))}
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              {tr('Cancel')}
            </Button>
            <Button
              disabled={invalid || count === 0}
              onClick={() => {
                onSave(changes);
              }}
            >
              {tr('Save & apply')}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
