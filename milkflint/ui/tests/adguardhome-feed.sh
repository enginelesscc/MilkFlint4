#!/bin/sh
# Exercise the feed migration in isolation, using temporary apk files.
set -eu
cd "$(dirname "$0")/../../../package/milkflint/milkflint-ui/files/features/adguardhome"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/repositories.d"
list="$tmp/repositories.d/milkflint.list"
sed -n '/^list=\/etc\/apk\//,/^fi$/p' uci-defaults | sed "s|/etc/apk/|$tmp/|g" > "$tmp/migrate.sh"
test -s "$tmp/migrate.sh"
echo aarch64_cortex-a53 > "$tmp/arch"
echo adguardhome > "$tmp/world"
sh "$tmp/migrate.sh"
[ ! -e "$list" ]

cat > "$tmp/old" <<'EOF'
# MilkFlint's own packages (AdGuard Home), tagged: only what asks for
# @milkflint comes from here
@milkflint https://milkflint-packages.pages.dev/packages/aarch64_cortex-a53/milkflint/packages.adb
EOF
cp "$tmp/old" "$list"
sh "$tmp/migrate.sh"
sh "$tmp/migrate.sh"
grep -q '^# @milkflint https://' "$list"
[ "$(cat "$tmp/world")" = adguardhome ]

sed 's/milkflint-packages.pages.dev/packages.example.org/' "$tmp/old" > "$list"
sh "$tmp/migrate.sh"
grep -q '^@milkflint https://packages.example.org/' "$list"
cp "$tmp/old" "$list"
echo 'adguardhome@milkflint' > "$tmp/world"
sh "$tmp/migrate.sh"
grep -q '^# @milkflint https://' "$list"
[ "$(cat "$tmp/world")" = adguardhome ]

cp "$tmp/old" "$list"
echo 'adguardhome@milkflint=1.2.3' > "$tmp/world"
sh "$tmp/migrate.sh"
cmp "$tmp/old" "$list"
echo 'adguardhome@milkflint' > "$tmp/world"
echo '@milkflint https://packages.example.org/custom' > "$tmp/repositories.d/custom.list"
sh "$tmp/migrate.sh"
cmp "$tmp/old" "$list"
[ "$(cat "$tmp/world")" = 'adguardhome@milkflint' ]
rm "$tmp/repositories.d/custom.list"
echo 'https://packages.example.org/other' >> "$list"
sh "$tmp/migrate.sh"
grep -Fxq 'https://packages.example.org/other' "$list"
[ "$(cat "$tmp/world")" = adguardhome ]
echo "AdGuard Home feed migration passed"
