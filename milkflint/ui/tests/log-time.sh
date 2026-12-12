#!/bin/sh
# Run with a host ucode binary. Never open the host kernel log or pstore.
set -eu
cd "$(dirname "$0")/../../../package/milkflint/milkflint-ui/files/features/logs"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

cat > "$tmp/clock.uc" <<'UCODE'
'use strict';
let files = {}, written = [], now = 3600;
const RAM = '/tmp/milkflint-logs';
function readfile(path) { return files[path]; }
function writefile(path, text) { files[path] = text; push(written, path); return length(text); }
UCODE
sed -n '/^const DAYS =/,/^\/\/ "1h/p' bin/logs-keeper >> "$tmp/clock.uc"
sed -n '/^const CLOCK =/,/^mkdir(RAM);/p' bin/logs-keeper |
	sed 's|time() / 3600|now / 3600|; /^mkdir(RAM);/d' >> "$tmp/clock.uc"
cat >> "$tmp/clock.uc" <<'UCODE'
mark_hour();
mark_hour();
now = 7199;
mark_hour();
assert(length(written) == 2);
now = 7200;
mark_hour();
assert(length(written) == 4);
assert(match(files['/dev/kmsg'], /[0-9]{2}:[0-9]{2}:[0-9]{2} [0-9]{4}/));
UCODE
ucode "$tmp/clock.uc"

cat > "$tmp/crash.uc" <<'UCODE'
'use strict';
const DISK = '/root/logs', PSTORE = '/sys/fs/pstore', KFENCE = 'BUG: KFENCE: ';
function stat(p) { return {mtime: 1700000000}; }
let file='dmesg-ramoops-0', marker='';
function readfile(p) { return p == '/proc/uptime' ? '2000.22 1999.0' : marker + 'old\nlong\ntrace\n'; }
function crash_files() { return [ file ]; }
function memory_reports(s) { return s.errors; }
function kernel_log(s) { return ''; }
function run(cmd) { return [ '@@', '[  345.01234] BUG: KFENCE: mock', 'trace' ]; }
UCODE
sed -n '/^const DAYS =/,/^\/\/ the kernel log KFENCE/p; /^function crash_lines/,/^\/\/ ubus carries/p' rpcd.uc >> "$tmp/crash.uc"
cat >> "$tmp/crash.uc" <<'UCODE'
const tail = crash_lines(2, {errors:0});
assert(length(tail)==2 && tail[0]=='trace' && index(tail[1],'2023')>=0);
file = 'console-ramoops-0';
assert(index(crash_lines(1, {errors:0})[0], 'time unknown')>=0);
marker='[ 3000.333] milkflint-logs: ---- Fri Dec 11 19:00:00 2026 | MilkFlint4 1.0 ----\n[ 6600.333] milkflint-logs: ---- Fri Dec 11 20:00:00 2026 | MilkFlint4 2.0 ----\n';
const line = crash_lines(1, {errors:0})[0];
assert(index(line,'20:00:00 2026 | MilkFlint4 2.0')>=0 && index(line,'2023')<0);
const k = crash_lines(4, {errors:1});
assert(index(k[0],'about')>=0 && index(k[1],'BUG: KFENCE')>=0);
assert(index(k[3],"about") >= 0);
UCODE
ucode "$tmp/crash.uc"
echo 'Log clock and crash timestamps passed'
