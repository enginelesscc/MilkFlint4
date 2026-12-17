include $(TOPDIR)/rules.mk

PKG_NAME:=milkflint-ui
PKG_VERSION:=1.0.0
PKG_RELEASE:=7
PKG_LICENSE:=MIT
PKG_BUILD_DEPENDS:=ucode/host

include $(INCLUDE_DIR)/package.mk

define Package/milkflint-ui
  SECTION:=luci
  CATEGORY:=LuCI
  TITLE:=MilkFlint web interface (dashboard and main settings)
  DEPENDS:=+luci-base +luci-theme-footstrap +rpcd +rpcd-mod-ucode +rpcd-mod-iwinfo +uhttpd +uhttpd-mod-ubus \
	+ucode +ucode-mod-fs +ucode-mod-uci +ucode-mod-resolv +ucode-mod-rtnl +ucode-mod-nl80211 +ucode-mod-socket +ethtool \
	+wpad-mbedtls +usteer +mesh11sd +sqm-scripts +tc-full
  PKGARCH:=all
  # the account the dnsproxy for devices sent through a VPN runs as (feature
  # adguardhome): its traffic is marked for the tunnel by its owner
  USERID:=adguardvpn=854:adguardvpn=854
endef

define Package/milkflint-ui/description
  MilkFlint's web interface for managing the router, served at its address.
  OpenWrt RPC and system libraries provide its backend services.
  htdocs/ is built from milkflint/ui/ (pnpm package).
endef

define Package/milkflint-ui/conffiles
/etc/config/milkflint
/etc/milkflint/adguardhome.key
/etc/milkflint/banip-feeds.json
/etc/milkflint/device-control.json
/etc/milkflint/devices.json
/etc/milkflint/home.json
/etc/milkflint/notifications.json
/etc/milkflint/themes.json
/etc/milkflint/vpn-profiles.json
endef

define Build/Compile
	rm -rf $(PKG_BUILD_DIR)/uc-check
	mkdir -p $(PKG_BUILD_DIR)/uc-check/libexec $(PKG_BUILD_DIR)/uc-check/rpcd $(PKG_BUILD_DIR)/uc-check/cgi $(PKG_BUILD_DIR)/uc-check/stubs
	for m in fs uci ubus resolv rtnl nl80211 socket math struct uloop log debug digest io zlib; do \
		touch "$(PKG_BUILD_DIR)/uc-check/stubs/$$$$m.so"; \
	done
	cp ./files/rpcd.uc $(PKG_BUILD_DIR)/uc-check/rpcd/milkflint.uc
	for f in ./files/features/*/rpcd.uc; do \
		[ -f "$$$$f" ] || continue; \
		id=$$$$(basename $$$$(dirname "$$$$f")); \
		cp "$$$$f" "$(PKG_BUILD_DIR)/uc-check/rpcd/milkflint-$$$$id.uc"; \
	done
	for f in ./files/features/*/bin/*; do \
		[ -f "$$$$f" ] || continue; \
		case "$$$$f" in *.uc) cp "$$$$f" $(PKG_BUILD_DIR)/uc-check/libexec/ ;; *) head -n 1 "$$$$f" | grep -q "ucode" && cp "$$$$f" $(PKG_BUILD_DIR)/uc-check/libexec/ || true ;; esac; \
	done
	for f in ./files/features/*/cgi; do \
		[ -f "$$$$f" ] || continue; \
		head -n 1 "$$$$f" | grep -q "ucode" || continue; \
		id=$$$$(basename $$$$(dirname "$$$$f")); \
		cp "$$$$f" "$(PKG_BUILD_DIR)/uc-check/cgi/milkflint-$$$$id"; \
	done
	for f in $(PKG_BUILD_DIR)/uc-check/rpcd/* $(PKG_BUILD_DIR)/uc-check/libexec/* $(PKG_BUILD_DIR)/uc-check/cgi/*; do \
		[ -f "$$$$f" ] || continue; \
		sed -i 's|/usr/libexec/milkflint/|$(PKG_BUILD_DIR)/uc-check/libexec/|g' "$$$$f"; \
	done
	UC="$(STAGING_DIR_HOSTPKG)/bin/ucode"; \
	[ -x "$$$$UC" ] || { echo "Missing host ucode compiler at $$$$UC" >&2; exit 1; }; \
	fail=0; \
	for f in $(PKG_BUILD_DIR)/uc-check/rpcd/* $(PKG_BUILD_DIR)/uc-check/libexec/* $(PKG_BUILD_DIR)/uc-check/cgi/*; do \
		[ -f "$$$$f" ] || continue; \
		if grep -qE '^[[:space:]]*export[[:space:]]' "$$$$f"; then \
			printf 'import * as _m from "%s";\n' "$$$$f" > "$(PKG_BUILD_DIR)/uc-check/_mod.uc"; \
			"$$$$UC" -L "$(PKG_BUILD_DIR)/uc-check/stubs" -c -o /dev/null "$(PKG_BUILD_DIR)/uc-check/_mod.uc" || { echo "ucode module compile check failed: $$$$f" >&2; fail=1; }; \
		else \
			"$$$$UC" -L "$(PKG_BUILD_DIR)/uc-check/stubs" -c -o /dev/null "$$$$f" || { echo "ucode compile check failed: $$$$f" >&2; fail=1; }; \
		fi; \
	done; \
	[ "$$$$fail" = 0 ]
endef

# Core files, then each feature's router side by convention
# (files/features/<id>/: rpcd.uc, acl.json, init, uci-defaults, preinit, cgi,
# bin/*, nftables.d/<position>/<chain>/*.nft for fw4's includes,
# hotplug.d/<subsystem>/* for /etc/hotplug.d, licenses/*:
# the license texts of what the feature installs, served at /licenses/<id>/
# for its page to link to and in /usr/share/licenses/<id>). A preinit
# hook runs after preinit restores the config a sysupgrade kept
# (80_mount_root), before anything in /etc/init.d. A cgi is served at
# /cgi-bin/milkflint-<id>.
define Package/milkflint-ui/install
	$(INSTALL_DIR) $(1)/www/milkflint $(1)/www/cgi-bin $(1)/usr/share/rpcd/acl.d $(1)/usr/share/rpcd/ucode \
		$(1)/etc/uci-defaults $(1)/etc/init.d $(1)/usr/libexec/milkflint \
		$(1)/etc/hotplug.d/ieee80211 $(1)/etc/hotplug.d/iface $(1)/etc/hotplug.d/net $(1)/lib/preinit
	$(CP) ./htdocs/* $(1)/www/milkflint/
	# Serve the same themed entry at / and /milkflint/ without a redirect page.
	$(INSTALL_DATA) ./htdocs/index.html $(1)/www/milkflint.html
	# Install the redirect under a unique path, then replace luci-base's owned
	# handler in postinst to avoid an opkg file ownership collision.
	$(INSTALL_DIR) $(1)/usr/share/milkflint
	$(INSTALL_BIN) ./files/luci-redirect.cgi $(1)/usr/share/milkflint/luci-redirect.cgi
	$(INSTALL_DATA) ./files/acl.json $(1)/usr/share/rpcd/acl.d/milkflint-ui.json
	$(INSTALL_DATA) ./files/rpcd.uc $(1)/usr/share/rpcd/ucode/milkflint
	$(INSTALL_BIN) ./files/uci-defaults.sh $(1)/etc/uci-defaults/90-milkflint-ui
	$(INSTALL_BIN) ./files/features/mesh/uci-defaults-migrate $(1)/etc/uci-defaults/92-milkflint-mesh-migrate
	# Footstrap Monokai milk overlays: ship privately, then copy in postinst so we
	# do not fight luci-theme-footstrap's apk ownership of the same paths.
	$(INSTALL_DIR) $(1)/usr/share/milkflint/luci-footstrap
	$(INSTALL_DATA) ./files/luci-footstrap/cascade.css $(1)/usr/share/milkflint/luci-footstrap/cascade.css
	$(INSTALL_DATA) ./files/luci-footstrap/fs-axes.js $(1)/usr/share/milkflint/luci-footstrap/fs-axes.js
	$(INSTALL_DATA) ./files/luci-footstrap/fs-appearance.js $(1)/usr/share/milkflint/luci-footstrap/fs-appearance.js
	$(INSTALL_DATA) ./files/luci-footstrap/partials/head.ut $(1)/usr/share/milkflint/luci-footstrap/head.ut
	for f in ./files/features/*/; do \
		id=$$$$(basename $$$$f); \
		[ ! -f $$$$f/rpcd.uc ] || $(INSTALL_DATA) $$$$f/rpcd.uc $(1)/usr/share/rpcd/ucode/milkflint-$$$$id; \
		[ ! -f $$$$f/acl.json ] || $(INSTALL_DATA) $$$$f/acl.json $(1)/usr/share/rpcd/acl.d/milkflint-$$$$id.json; \
		[ ! -f $$$$f/init ] || $(INSTALL_BIN) $$$$f/init $(1)/etc/init.d/milkflint-$$$$id; \
		[ ! -f $$$$f/uci-defaults ] || $(INSTALL_BIN) $$$$f/uci-defaults $(1)/etc/uci-defaults/91-milkflint-$$$$id; \
		[ ! -f $$$$f/preinit ] || $(INSTALL_DATA) $$$$f/preinit $(1)/lib/preinit/81_milkflint-$$$$id; \
		[ ! -f $$$$f/cgi ] || $(INSTALL_BIN) $$$$f/cgi $(1)/www/cgi-bin/milkflint-$$$$id; \
		[ ! -d $$$$f/bin ] || $(INSTALL_BIN) $$$$f/bin/* $(1)/usr/libexec/milkflint/; \
		[ ! -d $$$$f/nftables.d ] || { $(INSTALL_DIR) $(1)/usr/share/nftables.d && $(CP) $$$$f/nftables.d/* $(1)/usr/share/nftables.d/; }; \
		[ ! -d $$$$f/hotplug.d ] || { $(INSTALL_DIR) $(1)/etc/hotplug.d && $(CP) $$$$f/hotplug.d/* $(1)/etc/hotplug.d/; }; \
		[ ! -d $$$$f/licenses ] || { $(INSTALL_DIR) $(1)/www/licenses/$$$$id $(1)/usr/share/licenses && $(INSTALL_DATA) $$$$f/licenses/* $(1)/www/licenses/$$$$id/ && $(LN) /www/licenses/$$$$id $(1)/usr/share/licenses/$$$$id; }; \
	done
endef

# Apply Monokai milk Footstrap overlays after luci-theme-footstrap is on the rootfs
# (apk refuses two packages owning the same path).
define Package/milkflint-ui/postinst
#!/bin/sh
root="$${IPKG_INSTROOT}"
src="$${root}/usr/share/milkflint/luci-footstrap"
redirect="$${root}/usr/share/milkflint/luci-redirect.cgi"
if [ -f "$$redirect" ]; then
	cp -f "$$redirect" "$${root}/www/cgi-bin/luci"
	chmod 0755 "$${root}/www/cgi-bin/luci"
fi
[ -f "$$src/cascade.css" ] || exit 0
mkdir -p "$${root}/www/luci-static/footstrap" "$${root}/www/luci-static/resources" \
	"$${root}/usr/share/ucode/luci/template/themes/footstrap/partials"
cp -f "$$src/cascade.css" "$${root}/www/luci-static/footstrap/cascade.css"
cp -f "$$src/fs-axes.js" "$${root}/www/luci-static/resources/fs-axes.js"
cp -f "$$src/fs-appearance.js" "$${root}/www/luci-static/resources/fs-appearance.js"
[ -f "$$src/head.ut" ] && cp -f "$$src/head.ut" \
	"$${root}/usr/share/ucode/luci/template/themes/footstrap/partials/head.ut"
endef

$(eval $(call BuildPackage,milkflint-ui))
