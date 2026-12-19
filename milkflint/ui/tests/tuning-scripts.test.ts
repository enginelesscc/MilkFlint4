// Run the Wi-Fi scripts and hotplug handler against local debugfs fixtures.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
const root = mkdtempSync(join(tmpdir(), 'tuning-scripts-'));
after(() => {
  rmSync(root, { recursive: true, force: true });
});

mkdirSync(join(root, 'bin'));
// uci -q get <option>: from the environment, failing if unset, as uci does;
// uci -q show <config>.<section>: every option of it that's set
writeFileSync(
  join(root, 'bin', 'uci'),
  `#!/bin/sh
if [ "$2" = show ]; then
	p="UCI_$(echo "$3" | tr . _)_"
	env | while IFS='=' read -r k v; do
		case "$k" in "$p"*) printf "%s.%s='%s'\\n" "$3" "\${k#"$p"}" "$v" ;; esac
	done
	exit 0
fi
n=$(echo "$3" | tr . _)
eval "[ -n \\"\\\${UCI_$n+x}\\" ]" || exit 1
eval "printf '%s\\n' \\"\\$UCI_$n\\""
`,
);
writeFileSync(join(root, 'bin', 'logger'), '#!/bin/sh\nexit 0\n');
// iw phy <phy> info: phy0 is 2.4 GHz, phy1 5 GHz, phy2 6 GHz
writeFileSync(
  join(root, 'bin', 'iw'),
  `#!/bin/sh
case "$2" in
phy0) echo "Wiphy phy0"; echo "	Band 1:" ;;
phy1) echo "Wiphy phy1"; echo "	Band 2:" ;;
phy2) echo "Wiphy phy2"; echo "	Band 4:" ;;
esac
`,
);
chmodSync(join(root, 'bin', 'uci'), 0o755);
chmodSync(join(root, 'bin', 'logger'), 0o755);
chmodSync(join(root, 'bin', 'iw'), 0o755);

/** A script's copy with /sys pointing at the pretend files; its path */
function stage(name: string, dir = wifiBin): string {
  const text = readFileSync(join(dir, name), 'utf8')
    .replaceAll('/usr/libexec/milkflint/wifi-driver-band', join(root, 'wifi-driver-band'))
    .replaceAll('/sys/kernel/debug/ieee80211', join(root, 'ieee80211'));
  const path = join(root, name);
  writeFileSync(path, text);
  chmodSync(path, 0o755);
  return path;
}

/** The environment a script runs in: the pretend tools first; settings are uci option to value */
function envOf(settings: Record<string, string>, more: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = { PATH: `${join(root, 'bin')}:${process.env['PATH'] ?? ''}`, ...more };
  for (const [option, value] of Object.entries(settings)) env[`UCI_${option.replaceAll('.', '_')}`] = value;
  return env;
}

/** Runs a script with /sys pointing at the pretend files; settings are uci option to value */
function run(name: string, settings: Record<string, string>, args: string[] = [], dir = wifiBin): void {
  execFileSync('sh', [stage(name, dir), ...args], { env: envOf(settings), stdio: 'pipe' });
}

const wifiBin = fileURLToPath(new URL('../../../package/milkflint/milkflint-ui/files/features/wifi/bin/', import.meta.url));

// The setters probe the driver first. Model the read side of debugfs
// before inspecting the commands written to each file.
stage('wifi-driver-band', wifiBin);
const SPR_INITIAL = 'fixed';
const MURU_INITIAL = 'ofdma_dl 1\nofdma_ul 1\nmimo_dl 1\nmimo_ul 1';

function sprFile(phy: string): string {
  const dir = join(root, 'ieee80211', phy, 'mt76');
  mkdirSync(dir, { recursive: true });
  return join(dir, 'spatial_reuse');
}

function spr(settings: Record<string, string>, args: string[] = []): Record<string, string> {
  const phys = ['phy0', 'phy1', 'phy2'];
  for (const phy of phys) writeFileSync(sprFile(phy), SPR_INITIAL);
  run('wifi-spr', settings, args, wifiBin);
  return Object.fromEntries(phys.map((phy) => [phy, readFileSync(sprFile(phy), 'utf8').trim()]));
}

test('wifi-spr: each radio by its band, every one with no argument', () => {
  assert.deepEqual(spr({ 'milkflint.wifi.spr_5g': 'off' }), { phy0: 'auto', phy1: 'off', phy2: 'auto' });
  assert.deepEqual(spr({ 'milkflint.wifi.spr_2g': 'fixed', 'milkflint.wifi.spr_5g': 'off', 'milkflint.wifi.spr_6g': 'fixed' }), {
    phy0: 'fixed',
    phy1: 'off',
    phy2: 'fixed',
  });
  assert.deepEqual(spr({}), { phy0: 'auto', phy1: 'auto', phy2: 'auto' });
});

test('wifi-spr: anything else is auto', () => {
  assert.deepEqual(spr({ 'milkflint.wifi.spr_5g': 'on' }), { phy0: 'auto', phy1: 'auto', phy2: 'auto' });
  assert.deepEqual(spr({ 'milkflint.wifi.spr_5g': 'off; reboot' }), { phy0: 'auto', phy1: 'auto', phy2: 'auto' });
});

test('wifi-spr: only the radios named', () => {
  assert.deepEqual(spr({ 'milkflint.wifi.spr_5g': 'off' }, ['phy1']), { phy0: SPR_INITIAL, phy1: 'off', phy2: SPR_INITIAL });
});

test('wifi-spr: a radio whose driver refuses it doesn’t stop the others', () => {
  for (const phy of ['phy1', 'phy2']) writeFileSync(sprFile(phy), SPR_INITIAL);
  // a write that fails, as the driver's does when the firmware refuses
  rmSync(sprFile('phy0'), { force: true });
  mkdirSync(sprFile('phy0'));
  run('wifi-spr', { 'milkflint.wifi.spr_5g': 'off', 'milkflint.wifi.spr_6g': 'fixed' }, [], wifiBin);
  assert.equal(readFileSync(sprFile('phy1'), 'utf8').trim(), 'off');
  assert.equal(readFileSync(sprFile('phy2'), 'utf8').trim(), 'fixed');
  rmSync(sprFile('phy0'), { recursive: true, force: true });
});

test('wifi-spr: a driver without the file is left alone', () => {
  rmSync(join(root, 'ieee80211', 'phy1'), { recursive: true, force: true });
  mkdirSync(join(root, 'ieee80211', 'phy1'));
  run('wifi-spr', { 'milkflint.wifi.spr_5g': 'off' }, ['phy1'], wifiBin);
  assert.throws(() => readFileSync(join(root, 'ieee80211', 'phy1', 'mt76', 'spatial_reuse')));
});

function twtFile(phy: string): string {
  const dir = join(root, 'ieee80211', phy, 'mt76');
  mkdirSync(dir, { recursive: true });
  return join(dir, 'twt_policy');
}

function twt(settings: Record<string, string>, phy = 'phy1'): string[] {
  rmSync(twtFile(phy), { force: true });
  const initial = 'min_interval_ms 10\nmax_interval_ms 5000\nmin_wake_dur 128\nmax_flows 4\nmax_sta_flows 2\ntrigger never\n';
  writeFileSync(twtFile(phy), initial);
  run('wifi-twt', settings, [phy], wifiBin);
  return readFileSync(twtFile(phy), 'utf8').slice(initial.length).trim().split('\n');
}

const TWT_DEFAULTS = [
  'min_interval_ms 0',
  'max_interval_ms 60000',
  'min_interval_ms 0',
  'min_wake_dur 64',
  'max_flows 16',
  'max_sta_flows 8',
  'trigger allow',
];

test('wifi-twt: nothing set writes the driver’s defaults, so that clearing a setting takes', () => {
  assert.deepEqual(twt({}), TWT_DEFAULTS);
});

test('wifi-twt: the radio’s band’s settings, the shortest cleared first as the driver checks it against the longest', () => {
  assert.deepEqual(
    twt({
      'milkflint.wifi.twt_5g_max_interval': '5000',
      'milkflint.wifi.twt_5g_min_interval': '100',
      'milkflint.wifi.twt_5g_min_wake': '128',
      'milkflint.wifi.twt_5g_flows': '4',
      'milkflint.wifi.twt_5g_sta_flows': '2',
      'milkflint.wifi.twt_5g_trigger': 'never',
      'milkflint.wifi.twt_2g_max_interval': '100',
    }),
    [
      'min_interval_ms 0',
      'max_interval_ms 5000',
      'min_interval_ms 100',
      'min_wake_dur 128',
      'max_flows 4',
      'max_sta_flows 2',
      'trigger never',
    ],
  );
  assert.equal(twt({ 'milkflint.wifi.twt_2g_max_interval': '100' }, 'phy0')[1], 'max_interval_ms 100');
});

test('wifi-twt: what the driver couldn’t take isn’t written', () => {
  assert.deepEqual(
    twt({
      'milkflint.wifi.twt_5g_max_interval': '1; reboot',
      'milkflint.wifi.twt_5g_min_interval': '99999999999',
      'milkflint.wifi.twt_5g_min_wake': '256',
      'milkflint.wifi.twt_5g_flows': '17',
      'milkflint.wifi.twt_5g_sta_flows': '9',
      'milkflint.wifi.twt_5g_trigger': 'sometimes; reboot',
    }),
    TWT_DEFAULTS,
  );
});

test('wifi-twt: a driver without the file is left alone', () => {
  rmSync(join(root, 'ieee80211', 'phy1'), { recursive: true, force: true });
  mkdirSync(join(root, 'ieee80211', 'phy1'));
  run('wifi-twt', { 'milkflint.wifi.twt_5g_flows': '4' }, ['phy1'], wifiBin);
  assert.throws(() => readFileSync(join(root, 'ieee80211', 'phy1', 'mt76', 'twt_policy')));
});

function muruFile(phy: string): string {
  const dir = join(root, 'ieee80211', phy, 'mt76');
  mkdirSync(dir, { recursive: true });
  return join(dir, 'muru');
}

function muru(settings: Record<string, string>, args: string[] = []): Record<string, string> {
  const phys = ['phy0', 'phy1', 'phy2'];
  for (const phy of phys) writeFileSync(muruFile(phy), MURU_INITIAL);
  run('wifi-muru', settings, args, wifiBin);
  return Object.fromEntries(phys.map((phy) => [phy, readFileSync(muruFile(phy), 'utf8').trim()]));
}

const MURU_DEFAULT_LINE = 'ofdma_dl=1 ofdma_ul=0 mimo_dl=1 mimo_ul=0';

test('wifi-muru: defaults have download on and upload off, per band', () => {
  assert.deepEqual(muru({}), {
    phy0: MURU_DEFAULT_LINE,
    phy1: MURU_DEFAULT_LINE,
    phy2: MURU_DEFAULT_LINE,
  });
  assert.deepEqual(
    muru({
      'milkflint.wifi.muru_5g_ofdma_dl': '0',
      'milkflint.wifi.muru_5g_mimo_dl': '0',
      'milkflint.wifi.muru_2g_mimo_ul': '1',
      'milkflint.wifi.muru_6g_ofdma_ul': '1',
    }),
    {
      phy0: 'ofdma_dl=1 ofdma_ul=0 mimo_dl=1 mimo_ul=1',
      phy1: 'ofdma_dl=0 ofdma_ul=0 mimo_dl=0 mimo_ul=0',
      phy2: 'ofdma_dl=1 ofdma_ul=1 mimo_dl=1 mimo_ul=0',
    },
  );
});

test('wifi-muru: invalid values fall back to safe defaults', () => {
  assert.deepEqual(
    muru({
      'milkflint.wifi.muru_5g_ofdma_dl': '0; reboot',
      'milkflint.wifi.muru_5g_mimo_ul': '1; reboot',
      'milkflint.wifi.muru_5g_ofdma_ul': 'yes',
    }),
    { phy0: MURU_DEFAULT_LINE, phy1: MURU_DEFAULT_LINE, phy2: MURU_DEFAULT_LINE },
  );
});

test('wifi-muru: only the radios named, and a driver refusal does not stop the others', () => {
  assert.deepEqual(muru({ 'milkflint.wifi.muru_5g_mimo_dl': '0' }, ['phy1']), {
    phy0: MURU_INITIAL,
    phy1: 'ofdma_dl=1 ofdma_ul=0 mimo_dl=0 mimo_ul=0',
    phy2: MURU_INITIAL,
  });
  for (const phy of ['phy1', 'phy2']) writeFileSync(muruFile(phy), MURU_INITIAL);
  rmSync(muruFile('phy0'), { force: true });
  mkdirSync(muruFile('phy0'));
  run('wifi-muru', { 'milkflint.wifi.muru_5g_ofdma_dl': '0', 'milkflint.wifi.muru_6g_mimo_ul': '1' }, [], wifiBin);
  assert.equal(readFileSync(muruFile('phy1'), 'utf8').trim(), 'ofdma_dl=0 ofdma_ul=0 mimo_dl=1 mimo_ul=0');
  assert.equal(readFileSync(muruFile('phy2'), 'utf8').trim(), 'ofdma_dl=1 ofdma_ul=0 mimo_dl=1 mimo_ul=1');
  rmSync(muruFile('phy0'), { recursive: true, force: true });
});

test('wifi-muru: a driver without the file is left alone', () => {
  rmSync(join(root, 'ieee80211', 'phy1'), { recursive: true, force: true });
  mkdirSync(join(root, 'ieee80211', 'phy1'));
  run('wifi-muru', { 'milkflint.wifi.muru_5g_mimo_dl': '0' }, ['phy1'], wifiBin);
  assert.throws(() => readFileSync(join(root, 'ieee80211', 'phy1', 'mt76', 'muru')));
});

const wifiHotplug = fileURLToPath(
  new URL('../../../package/milkflint/milkflint-ui/files/features/wifi/hotplug.d/ieee80211/', import.meta.url),
);

/**
 * The ieee80211 hotplug, sourced as hotplug-call does, against the pretend /sys; it
 * runs wifi-muru in the background, which here it does in the foreground.
 * What each radio's muru file holds after.
 */
function muruHotplug(env: Record<string, string>, settings: Record<string, string> = {}): Record<string, string> {
  const phys = ['phy0', 'phy1', 'phy2'];
  for (const phy of phys) writeFileSync(muruFile(phy), MURU_INITIAL);
  for (const helper of ['wifi-muru', 'wifi-twt', 'wifi-spr']) stage(helper, wifiBin);
  const original = readFileSync(join(wifiHotplug, '35-milkflint-wifi-driver'), 'utf8');
  const text = original
    .replaceAll('/sys/kernel/debug/ieee80211', join(root, 'ieee80211'))
    .replaceAll('/usr/libexec/milkflint/wifi-', join(root, 'wifi-'))
    .replace(') > /dev/null 2>&1 &\n', ') > /dev/null 2>&1\n');
  assert.notEqual(text, original);
  assert.ok(!text.includes('2>&1 &'), 'the hotplug still leaves its job in the background');
  const path = join(root, 'muru.hotplug');
  writeFileSync(path, text);
  execFileSync('sh', ['-c', `. ${path}`], { env: envOf(settings, env), stdio: 'pipe' });
  return Object.fromEntries(phys.map((phy) => [phy, readFileSync(muruFile(phy), 'utf8').trim()]));
}

const UNTOUCHED = { phy0: MURU_INITIAL, phy1: MURU_INITIAL, phy2: MURU_INITIAL };

test('muru hotplug: only a radio that appears, and only with a setting of its own', () => {
  const set = { 'milkflint.wifi.muru_5g_mimo_dl': '0' };
  assert.deepEqual(muruHotplug({ ACTION: 'remove', DEVICENAME: 'phy1' }, set), UNTOUCHED);
  // none set: the driver starts on the defaults, nothing to write
  assert.deepEqual(muruHotplug({ ACTION: 'add', DEVICENAME: 'phy1' }), UNTOUCHED);
  // another feature's settings don't count
  assert.deepEqual(muruHotplug({ ACTION: 'add', DEVICENAME: 'phy1' }, { 'milkflint.wifi.twt_5g_flows': '4' }), UNTOUCHED);
  assert.deepEqual(muruHotplug({ ACTION: 'add', DEVICENAME: 'phy1' }, set), {
    ...UNTOUCHED,
    phy1: 'ofdma_dl=1 ofdma_ul=0 mimo_dl=0 mimo_ul=0',
  });
});

test('muru hotplug: the radio from DEVPATH when there is no DEVICENAME', () => {
  assert.deepEqual(
    muruHotplug(
      { ACTION: 'add', DEVPATH: '/devices/platform/soc/18000000.wifi/ieee80211/phy2' },
      { 'milkflint.wifi.muru_6g_mimo_ul': '1' },
    ),
    { ...UNTOUCHED, phy2: 'ofdma_dl=1 ofdma_ul=0 mimo_dl=1 mimo_ul=1' },
  );
});
