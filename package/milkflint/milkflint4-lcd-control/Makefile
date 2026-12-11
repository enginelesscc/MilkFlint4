include $(TOPDIR)/rules.mk

PKG_NAME:=milkflint4-lcd-control
PKG_VERSION:=1.0.0
PKG_RELEASE:=1
PKG_LICENSE:=MIT

include $(INCLUDE_DIR)/package.mk

define Package/milkflint4-lcd-control
  SECTION:=utils
  CATEGORY:=Utilities
  TITLE:=MilkFlint controls for the upstream GL.iNet panel
  DEPENDS:=+glinet-panel-ui
endef

define Package/milkflint4-lcd-control/description
  Schedule-compatible controls for the GL-BE14000 touchscreen controller.
  The upstream glinet-panel-ui package owns the DRM display and touch input.
endef

define Build/Configure
endef

define Build/Compile
endef

define Package/milkflint4-lcd-control/install
	$(INSTALL_DIR) $(1)/usr/libexec/milkflint
	$(INSTALL_BIN) ./files/lcd-ctl $(1)/usr/libexec/milkflint/lcd-ctl
endef

$(eval $(call BuildPackage,milkflint4-lcd-control))
