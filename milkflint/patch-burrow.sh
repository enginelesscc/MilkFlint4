#!/bin/sh
# SPDX-License-Identifier: GPL-2.0-only
set -eu

cd "$(dirname "$0")/.."
feed=feeds/burrow
if [ ! -e "$feed/.git" ]; then
	echo "Burrow feed missing. Run ./scripts/feeds update burrow first." >&2
	exit 1
fi

# scripts/feeds reuses pinned checkouts. A patch is already present only
# when Git can reverse all of its changes without a conflict.
set --
for patch in "$PWD"/package/milkflint/patches/feeds-burrow/*.patch; do
	if git -C "$feed" apply --reverse --check "$patch" 2>/dev/null; then
		printf 'Already applied %s\n' "${patch##*/}"
	else
		set -- "$@" "$patch"
	fi
done

# Check every pending patch before changing any files in the feed.
[ "$#" -gt 0 ] || exit 0
git -C "$feed" apply --check "$@"
git -C "$feed" apply "$@"
