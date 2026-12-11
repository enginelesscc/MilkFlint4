# Feed package patches

The firmware workflow copies these patches after `./scripts/feeds update -a`.
For a local build, run the following from the MilkFlint4 root after updating
the feeds and before building.

```sh
mkdir -p feeds/packages/net/usteer/patches
cp package/milkflint/patches/feeds-packages/usteer/*.patch \
   feeds/packages/net/usteer/patches/
mkdir -p feeds/packages/utils/glinet-panel-ui/patches
cp package/milkflint/patches/feeds-packages/glinet-panel-ui/*.patch \
   feeds/packages/utils/glinet-panel-ui/patches/
mkdir -p feeds/packages/utils/ucode-mod-lvgl/patches
cp package/milkflint/patches/feeds-packages/ucode-mod-lvgl/*.patch \
   feeds/packages/utils/ucode-mod-lvgl/patches/
```

If `usteer` already failed on the libpcap return values in `monitor.c`, rebuild
just that package after copying its patch, then resume the firmware build.

```sh
make package/feeds/packages/usteer/clean &&
make -j1 package/feeds/packages/usteer/compile V=s &&
make -j"$(nproc)" world
```
