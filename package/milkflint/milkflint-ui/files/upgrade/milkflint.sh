# OpenWrt calls this after it lists the settings and before it builds the archive.
milkflint_backup_history() {
	[ "${SAVE_OVERLAY:-0}" = 0 ] || return 0
	/usr/bin/ucode /usr/libexec/milkflint/backup-history "$1" >> "$1" ||
		echo "Could not add optional MilkFlint history to the backup." >&2
}

[ -z "${sysupgrade_init_conffiles:-}" ] || append sysupgrade_init_conffiles milkflint_backup_history
