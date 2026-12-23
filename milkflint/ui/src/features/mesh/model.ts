import { tr } from '@/lib/i18n';
import { type Change, sectionChanges, type Section, str } from '@/lib/api/uci';
import { ifaceRadios, isMloIface } from '@/lib/wifi-iface';

/** portal_detect codes we expose in v1. */
export type MeshRole = 'main-auto' | 'main-fixed' | 'peer';

export type MeshBand = '2g' | '2g40' | '5g' | '6g';

/** mesh_gate_encryption codes used by mesh11sd. */
export type GateEncryption = '0' | '1' | '2' | '3' | '4';

export interface MeshForm {
  enabled: boolean;
  autoConfig: boolean;
  role: MeshRole;
  autoMeshId: string;
  autoMeshKey: string;
  band: MeshBand;
  gateSsid: string;
  gateEncryption: GateEncryption;
  gateKey: string;
  ssidSuffix: boolean;
}

const ENC_LABELS: Record<GateEncryption, string> = {
  get '0'(): string {
    return tr('Open / OWE transition');
  },
  '1': 'WPA3 SAE',
  '2': 'WPA2/WPA3 mixed',
  '3': 'WPA2 PSK',
  '4': 'OWE',
};

// mesh11sd applies one gate configuration to every AP, even those
// on a different radio from the mesh backhaul.
const GATE_MODES: readonly GateEncryption[] = ['4', '1', '2', '3', '0'];
export function gateEncryptions(wireless: readonly Section[]): readonly GateEncryption[] {
  const six = new Set(wireless.filter((s) => s['.type'] === 'wifi-device' && str(s, 'band') === '6g').map((s) => s['.name']));
  const restricted = wireless.some(
    (s) =>
      s['.type'] === 'wifi-iface' &&
      (str(s, 'mode') ?? 'ap') === 'ap' &&
      (isMloIface(s) || ifaceRadios(s).some((radio) => six.has(radio))),
  );
  return restricted ? ['4', '1'] : GATE_MODES;
}

const ROLES: readonly MeshRole[] = ['main-auto', 'main-fixed', 'peer'];

export function encryptionLabel(v: GateEncryption): string {
  return ENC_LABELS[v];
}

export function roleFromPortalDetect(v: string | undefined): MeshRole {
  if (v === '0') return 'main-fixed';
  // 5 (TPE) and legacy 2 are specialised peers; treat as Access point in the UI
  // without changing their portal code on unrelated edits.
  if (v === '5' || v === '2') return 'peer';
  return 'main-auto';
}

/**
 * Ordinary home mesh: portal_detect=1 for both Main·auto and Access point
 * (WAN up → portal, WAN down → peer). Fixed portal is 0.
 * Do not use 5 (TPE / VXLAN trunk peer) for a normal AP — UI “peer” is
 * milkflint.mesh.role only; mesh11sd still sees portal_detect=1.
 */
export function portalDetectFor(role: MeshRole): string {
  if (role === 'main-fixed') return '0';
  return '1';
}

export function setupSection(mesh: Section[]): Section | undefined {
  return mesh.find((s) => s['.name'] === 'setup');
}

function parseRole(v: string | undefined): MeshRole | undefined {
  return ROLES.includes(v as MeshRole) ? (v as MeshRole) : undefined;
}

export function readForm(mesh: Section[], milkflint: Section[] = []): MeshForm {
  const s = setupSection(mesh);
  const meta = milkflint.find((x) => x['.name'] === 'mesh');
  const enc = (str(s, 'mesh_gate_encryption') ?? '4') as GateEncryption;
  const band = (str(s, 'auto_mesh_band') ?? '2g40') as MeshBand;
  const portal = str(s, 'portal_detect');
  return {
    enabled: str(s, 'enabled') === '1',
    autoConfig: ['1', '2'].includes(str(s, 'auto_config') ?? ''),
    // Prefer the UI intent we saved; fall back to portal_detect.
    role: parseRole(str(meta, 'role')) ?? roleFromPortalDetect(portal),
    autoMeshId: str(s, 'auto_mesh_id') ?? 'MilkFlint',
    autoMeshKey: str(s, 'auto_mesh_key') ?? '',
    band: band === '5g' || band === '6g' || band === '2g40' ? band : '2g',
    gateSsid: str(s, 'mesh_gate_base_ssid') ?? 'MilkFlint',
    gateEncryption: ['0', '1', '2', '3', '4'].includes(enc) ? enc : '4',
    gateKey: str(s, 'mesh_gate_key') ?? '',
    ssidSuffix: (str(s, 'ssid_suffix_enable') ?? '1') !== '0',
  };
}

export function validateForm(form: MeshForm, hasMeshInterface = false, gates = GATE_MODES): string | undefined {
  if (form.enabled && !form.autoConfig && !hasMeshInterface) {
    return tr('Add a wireless interface in mesh mode or turn on Auto-config before enabling mesh11sd.');
  }
  if (form.autoMeshId.trim() === '') return tr('Mesh ID is required on every node.');
  // The daemon hashes just the first word of these two options.
  if (/\s/.test(form.autoMeshId.trim()) || /\s/.test(form.autoMeshKey.trim()))
    return tr('Mesh ID and mesh key cannot contain spaces.');
  if (!gates.includes(form.gateEncryption)) return tr('The gate includes a 6 GHz or Multi-Link network. Choose WPA3 SAE or OWE.');
  const maxSsid = form.ssidSuffix ? 22 : 30;
  const ssid = form.gateSsid.replace(/\s+/g, '');
  if (ssid === '') return tr('Enter a Wi-Fi name for the mesh gateway.');
  if (new TextEncoder().encode(ssid).length > maxSsid) {
    return tr('Gate SSID must be ≤{0} bytes{1}.', maxSsid, form.ssidSuffix ? ' ' + tr('when the suffix is on') : '');
  }
  if (form.gateEncryption !== '0' && form.gateEncryption !== '4') {
    if (form.gateKey.trim() === '') return tr('Gate key is required for this encryption mode.');
    const size = new TextEncoder().encode(form.gateKey).length;
    if (size < 8) return tr('Gate key must be at least 8 bytes.');
    if (size > 63) return tr('Gate key must be at most 63 bytes.');
    if (/['\r\n\0]/.test(form.gateKey)) return tr('mesh11sd cannot apply a gate key with apostrophes or line breaks.');
  }
  return undefined;
}

export function toChanges(form: MeshForm, mesh: Section[], milkflint: Section[] = []): Change[] {
  const saved = readForm(mesh, milkflint);
  // A power-only change must not rewrite a manual mesh, its role or its keys.
  if (
    saved.enabled !== form.enabled &&
    JSON.stringify({ ...saved, enabled: form.enabled }) === JSON.stringify(form) &&
    setupSection(mesh) !== undefined
  )
    return sectionChanges('mesh11sd', mesh, 'setup', { enabled: form.enabled ? '1' : '0' });
  const section = setupSection(mesh);
  const values: Record<string, string | undefined> = {
    enabled: form.enabled ? '1' : '0',
    auto_config: form.autoConfig ? (str(section, 'auto_config') === '2' ? '2' : '1') : '0',
    portal_detect:
      form.role === saved.role ? (str(section, 'portal_detect') ?? portalDetectFor(form.role)) : portalDetectFor(form.role),
    auto_mesh_id: form.autoMeshId.trim(),
    auto_mesh_key: form.autoMeshKey.trim() === '' ? undefined : form.autoMeshKey.trim(),
    auto_mesh_band: form.band,
    mesh_gate_base_ssid: form.gateSsid.replace(/\s+/g, ''),
    mesh_gate_encryption: form.gateEncryption,
    mesh_gate_key: form.gateEncryption === '0' || form.gateEncryption === '4' ? undefined : form.gateKey,
    ssid_suffix_enable: form.ssidSuffix ? '1' : '0',
    // Keep an existing gate policy (including a disabled gate).
    mesh_gate_enable: str(setupSection(mesh), 'mesh_gate_enable') ?? '1',
  };
  const setup = sectionChanges('mesh11sd', mesh, 'setup', values).map((c) => (c.op === 'add' ? { ...c, type: 'mesh11sd' } : c));
  // Persist UI role separately: main-auto and peer both use portal_detect=1.
  const meta = sectionChanges('milkflint', milkflint, 'mesh', { role: form.role }).map((c) =>
    c.op === 'add' ? { ...c, type: 'mesh' } : c,
  );
  return [...setup, ...meta];
}

/**
 * First-boot uci-defaults for another OpenWrt 25.x AP.
 * Starts stopped with auto_config=0; a daemon with neither a mesh interface
 * nor auto-config only emits an error. Enable auto-config or add an interface
 * before starting it.
 */
export function firstBootScript(form: MeshForm): string {
  const lines = [
    '# MilkFlint4 mesh — paste into Firmware Selector "Script to run on first boot"',
    '# OpenWrt 25.12+. Same auto_mesh_id / gate SSID / key on every node.',
    '# The daemon stays stopped until this node has a mesh interface or auto-config is enabled.',
    "# To let mesh11sd create the interface after WAN is unplugged: set auto_config='1' and enabled='1', then restart it.",
    "#   uci set mesh11sd.setup.auto_config='1' && uci set mesh11sd.setup.enabled='1' && uci commit mesh11sd && /etc/init.d/mesh11sd enable && /etc/init.d/mesh11sd start",
    "uci set mesh11sd.setup.enabled='0'",
    "uci set mesh11sd.setup.auto_config='0'",
    "uci set mesh11sd.setup.portal_detect='1'",
    `uci set mesh11sd.setup.auto_mesh_id='${escapeUci(form.autoMeshId.trim())}'`,
  ];
  if (form.autoMeshKey.trim() !== '') {
    lines.push(`uci set mesh11sd.setup.auto_mesh_key='${escapeUci(form.autoMeshKey.trim())}'`);
  }
  lines.push(
    `uci set mesh11sd.setup.auto_mesh_band='${form.band}'`,
    `uci set mesh11sd.setup.mesh_gate_base_ssid='${escapeUci(form.gateSsid.replace(/\s+/g, ''))}'`,
    `uci set mesh11sd.setup.mesh_gate_encryption='${form.gateEncryption}'`,
  );
  if (form.gateEncryption !== '0' && form.gateEncryption !== '4') {
    lines.push(`uci set mesh11sd.setup.mesh_gate_key='${escapeUci(form.gateKey)}'`);
  }
  lines.push(
    `uci set mesh11sd.setup.ssid_suffix_enable='${form.ssidSuffix ? '1' : '0'}'`,
    'uci commit mesh11sd',
    '/etc/init.d/mesh11sd disable',
    'if /etc/init.d/mesh11sd running; then /etc/init.d/mesh11sd stop; fi',
    // Persist UI role: peer and main-auto both use portal_detect=1.
    'uci -q get milkflint.mesh >/dev/null 2>&1 || uci set milkflint.mesh=mesh',
    "uci set milkflint.mesh.role='peer'",
    'uci commit milkflint',
    '',
  );
  return lines.join('\n');
}

function escapeUci(v: string): string {
  return v.replace(/'/g, `'\\''`);
}
