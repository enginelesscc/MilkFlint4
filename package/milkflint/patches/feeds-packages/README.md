# Feed package patches

## usteer

OpenWrt applies the libpcap patch directly from this tree when preparing
usteer revision `7532e125`. Local builds and GitHub Actions use the same
rule in `include/package-defaults.mk`. A copy left in the feed by the old
instructions takes precedence, so the patch only runs once.

To recover from a failed build of `monitor.c`, rebuild just usteer and
then resume the firmware build.

```sh
make package/feeds/packages/usteer/clean &&
make -j1 package/feeds/packages/usteer/compile V=s &&
make -j"$(nproc)" world
```

## Display packages

The firmware workflow copies the display patches after `./scripts/feeds update -a`.
For a local build, run these commands from the MilkFlint4 root after updating
the feeds and before building.

```sh
mkdir -p feeds/packages/utils/glinet-panel-ui/patches
cp package/milkflint/patches/feeds-packages/glinet-panel-ui/*.patch \
   feeds/packages/utils/glinet-panel-ui/patches/
mkdir -p feeds/packages/utils/ucode-mod-lvgl/patches
cp package/milkflint/patches/feeds-packages/ucode-mod-lvgl/*.patch \
   feeds/packages/utils/ucode-mod-lvgl/patches/
```
