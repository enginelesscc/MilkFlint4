# SPDX-License-Identifier: MIT

include $(TOPDIR)/rules.mk

PKG_NAME:=burrow-ivpn
PKG_VERSION:=1.0.0
PKG_RELEASE:=1
PKG_LICENSE:=MIT

PKG_BUILD_DEPENDS:=ucode/host

include $(INCLUDE_DIR)/package.mk

define Package/burrow-ivpn
  SECTION:=net
  CATEGORY:=Network
  SUBMENU:=VPN
  TITLE:=IVPN provider for burrow
  DEPENDS:=+burrow
  PKGARCH:=all
endef

define Package/burrow-ivpn/description
IVPN WireGuard provider module for the burrow multi-provider VPN manager.
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
	$(CP) ./files/* $(PKG_BUILD_DIR)/
endef

define Build/Compile
	$(STAGING_DIR_HOSTPKG)/bin/ucode -c -o /dev/null $(PKG_BUILD_DIR)/usr/share/ucode/burrow/provider/ivpn.uc
	$(STAGING_DIR_HOSTPKG)/bin/ucode -c -o /dev/null $(PKG_BUILD_DIR)/usr/share/ucode/burrow/provider/ivpn/api.uc
	$(STAGING_DIR_HOSTPKG)/bin/ucode -c -o /dev/null $(PKG_BUILD_DIR)/usr/share/ucode/burrow/provider/ivpn/servers.uc
endef

define Package/burrow-ivpn/install
	$(INSTALL_DIR) $(1)/usr/share/ucode/burrow/provider/ivpn
	$(INSTALL_DATA) $(PKG_BUILD_DIR)/usr/share/ucode/burrow/provider/ivpn.uc \
		$(1)/usr/share/ucode/burrow/provider/ivpn.uc
	$(INSTALL_DATA) $(PKG_BUILD_DIR)/usr/share/ucode/burrow/provider/ivpn/api.uc \
		$(1)/usr/share/ucode/burrow/provider/ivpn/api.uc
	$(INSTALL_DATA) $(PKG_BUILD_DIR)/usr/share/ucode/burrow/provider/ivpn/servers.uc \
		$(1)/usr/share/ucode/burrow/provider/ivpn/servers.uc
endef

$(eval $(call BuildPackage,burrow-ivpn))
