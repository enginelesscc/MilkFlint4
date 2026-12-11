# SPDX-License-Identifier: GPL-2.0-only

include $(TOPDIR)/feeds/packages/lang/golang/golang-package.mk
PKG_FILE_DEPENDS+=$(TOPDIR)/package/milkflint/golang-package.mk

# The feed unexports GOROOT. Give trimmed Go binaries the same toolchain
# root that GO_BIN_PATH selects, including for the license generator.
MILKFLINT_GOROOT:=$(STAGING_DIR_HOSTPKG)/lib/go-$(GO_HOST_VERSION)
GO_PKG_BUILD_VARS+=GOROOT="$(MILKFLINT_GOROOT)"

# A stale host install stamp can leave PATH pointing at the system Go.
define MilkFlint/CheckGo
	@test -x "$(MILKFLINT_GOROOT)/bin/go" && \
		test -x "$(MILKFLINT_GOROOT)/pkg/tool/$(subst /,_,$(GO_HOST_OS_ARCH))/compile" && \
		test -d "$(MILKFLINT_GOROOT)/src/runtime" || { \
			echo "$(PKG_NAME): incomplete Go installation at $(MILKFLINT_GOROOT). Reinstall golang$(GO_HOST_VERSION)/host." >&2; \
			exit 1; \
		}
endef
Hooks/Compile/Pre+=MilkFlint/CheckGo
