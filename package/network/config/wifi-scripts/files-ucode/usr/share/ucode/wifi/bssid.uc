'use strict';

// The MT7996 can advertise a BSSID without receiving association requests on it.
// Match the band selection and first-octet allocation in wireless-macaddr.uc.
function bytes(mac) {
	if (!match(mac, /^[0-9a-fA-F]{2}(:[0-9a-fA-F]{2}){5}$/))
		return null;
	return map(split(mac, ':'), (part) => hex(part));
}

function matches_base(addr, base, mask) {
	if (!base)
		return false;

	if (mask && length(filter(mask, (v) => v != 0))) {
		for (let i = 0; i < 6; i++)
			if ((addr[i] ^ base[i]) & (0xff ^ mask[i]))
				return false;
		return true;
	}

	// With no mask, allow the factory address or one of the 32 local
	// addresses netifd derives by changing bits 2 through 6.
	for (let i = 1; i < 6; i++)
		if (addr[i] != base[i])
			return false;
	return addr[0] == base[0] || ((addr[0] ^ (base[0] | 2)) & 0x83) == 0;
}

export function valid_bssid(mac, primary, addresses, mask_text, radio) {
	let addr = bytes(mac);
	if (!addr || (addr[0] & 1))
		return false;

	let mask = bytes(mask_text);
	if (radio == null) {
		for (let base in [ primary, ...addresses ])
			if (matches_base(addr, bytes(base), mask))
				return true;
		return false;
	}

	// Radio 0 uses the phy address. Other radios use their own address
	// only if the driver lists it exactly once.
	let idx = int(radio);
	let base = addresses[idx];
	if (!(idx > 0) || !base || length(filter(addresses, (v) => v == base)) != 1)
		base = primary;
	return matches_base(addr, bytes(base), mask);
};
