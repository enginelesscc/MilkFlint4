import { isGuestNetwork } from '../wifi-guest/guest';
import { type Family, type FirewallConfig, isInternetZone, portError, portsOverlap, type Rule, zonePhrase } from './model';

export interface RulePreviewInput {
  name: string;
  src: string;
  dest: string;
  proto: readonly string[];
  family: Family;
  target: string;
  enabled: boolean;
  limit: string;
  scheduled: boolean;
  destPort: readonly string[];
  destPortExclude: readonly string[];
  srcPort: readonly string[];
  srcPortExclude: readonly string[];
  srcIp: readonly string[];
  srcIpExclude: readonly string[];
  destIp: readonly string[];
  destIpExclude: readonly string[];
  srcMac: readonly string[];
  icmpType: readonly string[];
}

export interface PreviewWarning {
  severity: 'destructive' | 'warning';
  title: string;
  detail: string;
}

export interface RuleChangePreviewData {
  headline: string;
  sentence: string;
  actionTone: 'allow' | 'block' | 'neutral';
  exposure: 'none' | 'scoped' | 'high';
  exposureLabel: string;
  sourceLabel: string;
  destinationLabel: string;
  protocolLabel: string;
  portsLabel: string;
  sourceFilterLabel: string;
  familyLabel: string;
  warnings: PreviewWarning[];
  changes: string[];
}

const PORT_PROTOS = new Set(['tcp', 'udp', 'sctp', 'udplite', 'dccp', 'all']);

const SENSITIVE_PORTS: readonly { port: string; label: string }[] = [
  { port: '22', label: 'SSH (22)' },
  { port: '23', label: 'Telnet (23)' },
  { port: '53', label: 'DNS (53)' },
  { port: '80', label: 'HTTP (80)' },
  { port: '443', label: 'HTTPS (443)' },
  { port: '445', label: 'SMB (445)' },
  { port: '3389', label: 'RDP (3389)' },
  { port: '8080', label: 'HTTP alt (8080)' },
  { port: '8443', label: 'HTTPS alt (8443)' },
];

function portSpan(token: string): number {
  if (portError(token) !== undefined) return 0;
  const [a = '0', b] = token.split(/[-:]/);
  return b === undefined ? 1 : Math.max(1, Number(b) - Number(a) + 1);
}

function zoneText(name: string, dir: 'src' | 'dest', cfg: FirewallConfig): string {
  if (name === '@router') return 'the router itself';
  if (name === '*') return 'any zone (including the internet)';
  return zonePhrase(name, dir, cfg);
}

function protoText(proto: readonly string[]): string {
  if (proto.length === 0) return 'TCP and UDP';
  if (proto.includes('all')) return 'all protocols';
  return proto.map((p) => p.toUpperCase()).join(', ');
}

function familyText(family: Family): string {
  if (family === 'ipv4') return 'IPv4 only';
  if (family === 'ipv6') return 'IPv6 only';
  return 'IPv4 & IPv6';
}

function listText(include: readonly string[], exclude: readonly string[], emptyText: string): string {
  const parts: string[] = [];
  if (include.length > 0) parts.push(include.join(', '));
  if (exclude.length > 0) parts.push(`except ${exclude.join(', ')}`);
  return parts.length > 0 ? parts.join(' ') : emptyText;
}

function actionVerb(target: string): { label: string; tone: 'allow' | 'block' | 'neutral' } {
  switch (target.toUpperCase()) {
    case 'ACCEPT':
      return { label: 'Allows', tone: 'allow' };
    case 'DROP':
      return { label: 'Silently drops', tone: 'block' };
    case 'REJECT':
      return { label: 'Rejects', tone: 'block' };
    default:
      return { label: `Applies ${target}`, tone: 'neutral' };
  }
}

export function buildRulePreview(input: RulePreviewInput, cfg: FirewallConfig, original?: Rule): RuleChangePreviewData {
  const srcZone = cfg.zones.find((z) => z.name === input.src);
  const destZone = cfg.zones.find((z) => z.name === input.dest);
  const fromInternet = input.src === '*' || (srcZone !== undefined && isInternetZone(srcZone));
  const fromGuest = srcZone !== undefined && isGuestNetwork(srcZone.name);
  const toInternal = input.dest === '@router' || input.dest === '*' || (destZone !== undefined && !isInternetZone(destZone));

  const verb = actionVerb(input.target);
  const sourceLabel = zoneText(input.src, 'src', cfg);
  const destinationLabel = zoneText(input.dest, 'dest', cfg);
  const protocolLabel = protoText(input.proto);
  const portsApply = input.proto.length === 0 || input.proto.some((p) => PORT_PROTOS.has(p));
  const portsLabel =
    input.icmpType.length > 0
      ? `ICMP: ${input.icmpType.join(', ')}`
      : portsApply
        ? listText(input.destPort, input.destPortExclude, 'All ports')
        : 'N/A for protocol';
  const sourceFilterLabel =
    input.srcIp.length > 0 || input.srcIpExclude.length > 0
      ? listText(input.srcIp, input.srcIpExclude, 'Any address')
      : input.srcMac.length > 0
        ? `MAC: ${input.srcMac.join(', ')}`
        : 'Any address';

  const warnings: PreviewWarning[] = [];
  const totalSpan = input.destPort.reduce((sum, p) => sum + portSpan(p), 0);
  const hitsSensitive = input.destPort.some(
    (p) => portError(p) === undefined && SENSITIVE_PORTS.some((s) => portsOverlap(s.port, p)),
  );
  const sensitiveNames = SENSITIVE_PORTS.filter((s) =>
    input.destPort.some((p) => portError(p) === undefined && portsOverlap(s.port, p)),
  ).map((s) => s.label);

  const isAllowFromUntrusted = input.enabled && input.target === 'ACCEPT' && (fromInternet || fromGuest) && toInternal;

  if (isAllowFromUntrusted && portsApply && input.destPort.length === 0 && input.srcIp.length === 0) {
    warnings.push({
      severity: 'destructive',
      title: 'Exposes every port without source limits',
      detail: `Allows ${fromInternet ? 'the internet' : 'guest devices'} to reach every port on ${destinationLabel}. Add destination ports or restrict source IP addresses.`,
    });
  } else if (isAllowFromUntrusted && hitsSensitive) {
    warnings.push({
      severity: 'destructive',
      title: `Exposes sensitive ${sensitiveNames.length === 1 ? 'port' : 'ports'}: ${sensitiveNames.join(', ')}`,
      detail: `Allowing ${fromInternet ? 'internet' : 'guest'} access to ${sensitiveNames.join(', ')} on ${destinationLabel} increases attack surface. Prefer VPN remote access or source IP limits.`,
    });
  }

  if (isAllowFromUntrusted && totalSpan > 100) {
    warnings.push({
      severity: 'warning',
      title: `Wide port range (${String(totalSpan)} ports)`,
      detail: 'Exposing more than 100 ports from an untrusted network makes accidental service exposure more likely.',
    });
  }

  if (input.enabled && input.target === 'ACCEPT' && input.src === '*') {
    warnings.push({
      severity: 'warning',
      title: 'Source is set to any zone (*)',
      detail: 'Matches traffic arriving from every zone, including WAN and guest networks.',
    });
  }

  if (input.enabled && input.target === 'ACCEPT' && fromInternet && input.dest === '*') {
    warnings.push({
      severity: 'destructive',
      title: 'Destination is set to any zone (*)',
      detail: 'Internet traffic matching this rule can reach every internal zone.',
    });
  }

  const exposure: 'none' | 'scoped' | 'high' =
    !input.enabled || input.target !== 'ACCEPT' || !fromInternet || !toInternal
      ? 'none'
      : warnings.some((w) => w.severity === 'destructive') || input.src === '*'
        ? 'high'
        : 'scoped';

  const exposureLabel = !input.enabled
    ? 'Disabled (no live effect)'
    : exposure === 'high'
      ? 'High internet exposure'
      : exposure === 'scoped'
        ? 'Scoped internet exposure'
        : input.target === 'DROP' || input.target === 'REJECT'
          ? 'Blocks matching traffic'
          : 'Internal / outbound only';

  const portPhrase =
    input.icmpType.length > 0
      ? ` for ICMP (${input.icmpType.join(', ')})`
      : portsApply && input.destPort.length > 0
        ? ` on port ${input.destPort.join(', ')}`
        : portsApply
          ? ' on all ports'
          : '';
  const srcFilterPhrase =
    input.srcIp.length > 0
      ? ` from ${input.srcIp.join(', ')}`
      : input.srcMac.length > 0
        ? ` from MAC ${input.srcMac.join(', ')}`
        : '';
  const schedPhrase = input.scheduled ? ' during its active schedule' : '';
  const limitPhrase = input.limit.trim() !== '' ? ` (up to ${input.limit.trim()})` : '';

  const sentence = input.enabled
    ? `${verb.label} ${protocolLabel} traffic from ${sourceLabel}${srcFilterPhrase} to ${destinationLabel}${portPhrase}${schedPhrase}${limitPhrase}.`
    : `Rule is off: it would ${verb.label.toLowerCase()} ${protocolLabel} traffic from ${sourceLabel} to ${destinationLabel}${portPhrase}, but does nothing while disabled.`;

  const headline = input.enabled
    ? `${verb.label} ${protocolLabel} → ${input.dest === '@router' ? 'Router' : input.dest}`
    : 'Rule disabled (inactive)';

  const changes: string[] = [];
  if (original !== undefined) {
    if (original.enabled !== input.enabled)
      changes.push(`State: ${original.enabled ? 'On' : 'Off'} → ${input.enabled ? 'On' : 'Off'}`);
    if (original.target !== input.target) changes.push(`Action: ${original.target} → ${input.target}`);
    const origSrc = original.src ?? '@router';
    const origDest = original.dest ?? '@router';
    if (origSrc !== input.src) changes.push(`Source zone: ${origSrc} → ${input.src}`);
    if (origDest !== input.dest) changes.push(`Destination zone: ${origDest} → ${input.dest}`);
    const origPorts = original.destPort.length > 0 ? original.destPort.join(', ') : 'all';
    const nextPorts = input.destPort.length > 0 ? input.destPort.join(', ') : 'all';
    if (origPorts !== nextPorts) changes.push(`Destination ports: ${origPorts} → ${nextPorts}`);
    const origProto = original.proto.length > 0 ? original.proto.join(', ') : 'tcp udp';
    const nextProto = input.proto.length > 0 ? input.proto.join(', ') : 'tcp udp';
    if (origProto !== nextProto) changes.push(`Protocol: ${origProto} → ${nextProto}`);
    if (original.family !== input.family) changes.push(`Family: ${original.family} → ${input.family}`);
  }

  return {
    headline,
    sentence,
    actionTone: input.enabled ? verb.tone : 'neutral',
    exposure,
    exposureLabel,
    sourceLabel,
    destinationLabel,
    protocolLabel,
    portsLabel,
    sourceFilterLabel,
    familyLabel: familyText(input.family),
    warnings,
    changes,
  };
}

export interface ForwardPreviewInput {
  name: string;
  src: string;
  proto: string;
  extPort: string;
  intPort: string;
  ip: string;
  srcIp: string;
  dmz: boolean;
  reflection: boolean;
}

export interface ForwardChangePreviewData {
  headline: string;
  sentence: string;
  exposureLabel: string;
  exposure: 'scoped' | 'high';
  warnings: PreviewWarning[];
}

export function buildForwardPreview(input: ForwardPreviewInput, cfg: FirewallConfig): ForwardChangePreviewData {
  const fromInternet = cfg.zones.some((z) => z.name === input.src && isInternetZone(z));
  const srcLabel = fromInternet ? 'the internet' : zonePhrase(input.src, 'src', cfg);
  const targetLabel = input.ip === '@router' ? 'this router' : input.ip !== '' ? input.ip : 'the chosen device';
  const extTrim = input.extPort.trim();
  const intTrim = input.intPort.trim();
  const ext = extTrim !== '' ? extTrim : '—';
  const intP = intTrim !== '' ? intTrim : ext;
  const protoLabel = input.dmz ? 'all protocols' : input.proto === 'tcp udp' ? 'TCP and UDP' : input.proto.toUpperCase();
  const portLabel = input.dmz ? 'every unforwarded port' : ext === intP ? `port ${ext}` : `port ${ext} → internal port ${intP}`;
  const whoLabel = input.srcIp.trim() !== '' ? ` from ${input.srcIp.trim()}` : ' from anyone';

  const warnings: PreviewWarning[] = [];
  if (input.dmz) {
    warnings.push({
      severity: 'destructive',
      title: 'Full DMZ exposure',
      detail: `Every incoming port from ${srcLabel} not handled elsewhere will be sent to ${targetLabel}.`,
    });
  } else if (portError(ext) === undefined) {
    const hit = SENSITIVE_PORTS.filter(
      (s) => portsOverlap(s.port, ext) || (portError(intP) === undefined && portsOverlap(s.port, intP)),
    );
    if (hit.length > 0) {
      warnings.push({
        severity: input.ip === '@router' ? 'destructive' : 'warning',
        title: `Exposes ${hit.map((h) => h.label).join(', ')}`,
        detail:
          input.ip === '@router'
            ? 'Forwards directly to a sensitive service on the router itself.'
            : 'Make sure the target device enforces strong authentication and updates.',
      });
    }
    if (portSpan(ext) > 100) {
      warnings.push({
        severity: 'warning',
        title: `Wide port range (${String(portSpan(ext))} ports)`,
        detail: 'Forwarding a large port range exposes many ports on the target device.',
      });
    }
  }

  const high = warnings.some((w) => w.severity === 'destructive');
  return {
    headline: input.dmz ? `DMZ forward → ${targetLabel}` : `Forward ${protoLabel} ${ext} → ${targetLabel}`,
    sentence: `Exposes ${protoLabel} ${portLabel} on ${targetLabel} to ${srcLabel}${whoLabel}.${input.reflection ? ' NAT loopback allows testing via your public IP from LAN.' : ''}`,
    exposure: high ? 'high' : 'scoped',
    exposureLabel: high ? 'High internet exposure' : 'Scoped port forward',
    warnings,
  };
}
