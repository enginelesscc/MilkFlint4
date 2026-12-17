'use strict';

import { valid_bssid } from 'wifi.bssid';

let primary = '10:11:22:33:44:55';
let bands = [ primary, '10:11:22:33:44:56', '10:11:22:33:44:57' ];
let zero = '00:00:00:00:00:00';

assert(valid_bssid(primary, primary, bands, zero, 0));
assert(valid_bssid(bands[1], primary, bands, zero, 1));
assert(valid_bssid('16:11:22:33:44:56', primary, bands, zero, 1));
assert(!valid_bssid('92:11:22:33:44:56', primary, bands, zero, 1));
assert(!valid_bssid(bands[1], primary, bands, zero, 0));
assert(!valid_bssid(primary, primary, bands, zero, 2));
assert(!valid_bssid('random', primary, bands, zero, 1));
assert(!valid_bssid('02:11:22:33:AA:56', primary, bands, zero, 1));
assert(!valid_bssid('13:11:22:33:44:56', primary, bands, zero, 1));
assert(valid_bssid(primary, primary, [primary, bands[1], bands[1]], zero, 1));
assert(valid_bssid(bands[2], primary, bands, zero, null));
assert(valid_bssid('10:11:22:33:44:5f', primary, bands, '00:00:00:00:00:0f', 2));
assert(!valid_bssid('10:11:22:33:44:6f', primary, bands, '00:00:00:00:00:0f', 2));
