// Shared helpers for MilkFlint "content-filtering" (used by both rpcd.uc
// and adguardhome-monitor). Reads UCI (/etc/config/milkflint), reconciles
// AdGuard Home global safety settings, per-person profiles, scheduled blocked
// services, curated category blocklists, managed custom rules, and fw4/nftables
// DoT/DoH anti-bypass sets without disabling WED hardware acceleration.
'use strict';

import { cursor } from 'uci';

export const MARKER_START = '! --- milkflint:contentfilter:start ---';
export const MARKER_END = '! --- milkflint:contentfilter:end ---';
export const LIST_PREFIX = '[MilkFlint] ';
export const CATALOG_CACHE = '/var/run/milkflint/contentfilter-catalog.json';
export const CATALOG_TTL_S = 600;

export const CURATED_LISTS = {
	adult: {
		id: 'adult',
		name: '[MilkFlint] Adult content (HaGeZi NSFW)',
		url: 'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/nsfw.txt',
		description: 'Blocks adult and pornographic domains across the network.'
	},
	gambling: {
		id: 'gambling',
		name: '[MilkFlint] Gambling (HaGeZi)',
		url: 'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/gambling.mini.txt',
		description: 'Blocks online casinos, betting, and gambling sites.'
	},
	malware: {
		id: 'malware',
		name: '[MilkFlint] Threat intelligence & phishing (HaGeZi)',
		url: 'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/tif.mini.txt',
		description: 'Blocks known malware hosts, phishing, and scam domains.'
	},
	ads: {
		id: 'ads',
		name: '[MilkFlint] Ads & trackers (HaGeZi Pro Mini)',
		url: 'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/pro.mini.txt',
		description: 'Blocks intrusive advertising, telemetry, and tracking domains.'
	},
	doh_bypass: {
		id: 'doh_bypass',
		name: '[MilkFlint] Encrypted DNS & proxy bypass (HaGeZi)',
		url: 'https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/adblock/doh-vpn-proxy-bypass.txt',
		description: 'Blocks public DoH/DoT domains and common filter-bypass proxies.'
	}
};

export const SAFESEARCH_KEYS = [ 'bing', 'duckduckgo', 'ecosia', 'google', 'pixabay', 'yandex', 'youtube' ];

export const CATEGORY_SERVICES = {
	social: [
		'facebook', 'instagram', 'tiktok', 'snapchat', 'twitter', 'reddit',
		'pinterest', 'linkedin', 'mastodon', 'bluesky', 'threads', 'tumblr', 'vk', 'weibo'
	],
	games: [
		'roblox', 'steam', 'epic_games', 'minecraft', 'leagueoflegends',
		'blizzard_entertainment', 'ea', 'nintendo', 'playstation', 'xboxlive',
		'riot_games', 'rockstar_games', 'ubisoft', 'activision_blizzard', 'gog'
	],
	entertainment: [
		'youtube', 'netflix', 'twitch', 'disneyplus', 'hulu', 'prime_video',
		'spotify', 'apple_tv_plus', 'crunchyroll', 'hbomax', 'paramount_plus',
		'peacock_tv', 'vimeo', 'dailymotion'
	],
	shopping: [
		'amazon', 'ebay', 'aliexpress', 'temu', 'shein', 'walmart', 'target', 'bestbuy', 'etsy'
	],
	gambling: [
		'bet365', 'betfair', 'betway', 'draftkings', 'fanduel', 'pokerstars', '888'
	],
	messaging: [
		'discord', 'whatsapp', 'telegram', 'signal', 'skype', 'viber', 'wechat', 'line', 'kakaotalk'
	],
	dating: [
		'tinder', 'bumble', 'hinge', 'okcupid', 'match', 'badoo', 'grindr'
	]
};

export const FALLBACK_CATALOG = {
	groups: [
		{ id: 'social_network', name: 'Social network' },
		{ id: 'gaming', name: 'Gaming' },
		{ id: 'streaming', name: 'Streaming & entertainment' },
		{ id: 'shopping', name: 'Shopping' },
		{ id: 'gambling', name: 'Gambling' },
		{ id: 'messengers', name: 'Messaging' },
		{ id: 'dating', name: 'Dating' }
	],
	services: [
		{ id: 'facebook', name: 'Facebook', group_id: 'social_network' },
		{ id: 'instagram', name: 'Instagram', group_id: 'social_network' },
		{ id: 'tiktok', name: 'TikTok', group_id: 'social_network' },
		{ id: 'snapchat', name: 'Snapchat', group_id: 'social_network' },
		{ id: 'twitter', name: 'X (Twitter)', group_id: 'social_network' },
		{ id: 'reddit', name: 'Reddit', group_id: 'social_network' },
		{ id: 'pinterest', name: 'Pinterest', group_id: 'social_network' },
		{ id: 'roblox', name: 'Roblox', group_id: 'gaming' },
		{ id: 'steam', name: 'Steam', group_id: 'gaming' },
		{ id: 'epic_games', name: 'Epic Games', group_id: 'gaming' },
		{ id: 'minecraft', name: 'Minecraft', group_id: 'gaming' },
		{ id: 'playstation', name: 'PlayStation', group_id: 'gaming' },
		{ id: 'xboxlive', name: 'Xbox Live', group_id: 'gaming' },
		{ id: 'nintendo', name: 'Nintendo', group_id: 'gaming' },
		{ id: 'youtube', name: 'YouTube', group_id: 'streaming' },
		{ id: 'netflix', name: 'Netflix', group_id: 'streaming' },
		{ id: 'twitch', name: 'Twitch', group_id: 'streaming' },
		{ id: 'disneyplus', name: 'Disney+', group_id: 'streaming' },
		{ id: 'spotify', name: 'Spotify', group_id: 'streaming' },
		{ id: 'amazon', name: 'Amazon', group_id: 'shopping' },
		{ id: 'temu', name: 'Temu', group_id: 'shopping' },
		{ id: 'ebay', name: 'eBay', group_id: 'shopping' },
		{ id: 'aliexpress', name: 'AliExpress', group_id: 'shopping' },
		{ id: 'discord', name: 'Discord', group_id: 'messengers' },
		{ id: 'whatsapp', name: 'WhatsApp', group_id: 'messengers' },
		{ id: 'telegram', name: 'Telegram', group_id: 'messengers' },
		{ id: 'tinder', name: 'Tinder', group_id: 'dating' },
		{ id: 'bumble', name: 'Bumble', group_id: 'dating' }
	]
};

export const DOH_IPV4 = [
	'1.1.1.1', '1.0.0.1', '1.1.1.2', '1.0.0.2', '1.1.1.3', '1.0.0.3',
	'8.8.8.8', '8.8.4.4',
	'9.9.9.9', '9.9.9.10', '9.9.9.11', '149.112.112.112',
	'94.140.14.14', '94.140.15.15', '94.140.14.15', '94.140.15.16',
	'208.67.222.222', '208.67.220.220',
	'45.90.28.0/24', '45.90.30.0/24',
	'185.228.168.0/24', '76.76.2.0/24',
	'194.242.2.2', '194.242.2.3'
];

export const DOH_IPV6 = [
	'2606:4700:4700::1111', '2606:4700:4700::1001',
	'2001:4860:4860::8888', '2001:4860:4860::8844',
	'2620:fe::fe', '2620:fe::9',
	'2a10:50c0::ad1:ff', '2a10:50c0::ad2:ff',
	'2620:119:35::35', '2620:119:53::53',
	'2a07:a8c0::/48', '2a07:a8c1::/48'
];

const WEEKDAYS_LOWER = {
	mon: 'mon', tue: 'tue', wed: 'wed', thu: 'thu', fri: 'fri', sat: 'sat', sun: 'sun',
	monday: 'mon', tuesday: 'tue', wednesday: 'wed', thursday: 'thu', friday: 'fri', saturday: 'sat', sunday: 'sun'
};

export function as_list(v) {
	return (type(v) == 'array') ? v : (v != null && v != '') ? [ v ] : [];
};

export function normalize_domain(raw) {
	if (type(raw) != 'string')
		return null;
	const d = lc(trim(raw));
	if (length(d) < 3 || length(d) > 253)
		return null;
	if (!match(d, /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/))
		return null;
	return d;
};

function clean_domains(vals) {
	const out = [];
	for (let raw in as_list(vals)) {
		const d = normalize_domain(raw);
		if (d && !(d in out))
			push(out, d);
	}
	return out;
}

function clean_tokens(vals, pat) {
	const out = [];
	for (let v in as_list(vals)) {
		const t = lc(trim(`${v ?? ''}`));
		if (t != '' && match(t, pat) && !(t in out))
			push(out, t);
	}
	return out;
}

function clean_days(vals) {
	const out = [];
	for (let v in as_list(vals)) {
		const k = WEEKDAYS_LOWER[lc(trim(`${v ?? ''}`))];
		if (k && !(k in out))
			push(out, k);
	}
	return out;
}

function parse_hhmm_ms(raw) {
	if (type(raw) != 'string')
		return null;
	const m = match(trim(raw), /^([01][0-9]|2[0-3]):([0-5][0-9])$/);
	if (!m)
		return null;
	return ((+m[1]) * 60 + (+m[2])) * 60000;
}

const CANONICAL_DAYS = [ 'sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat' ];

export function build_schedule(enabled, days, start_hhmm, stop_hhmm) {
	if (!enabled)
		return { time_zone: 'Local' };
	const start = parse_hhmm_ms(start_hhmm);
	const end = parse_hhmm_ms(stop_hhmm);
	const clean = clean_days(days);
	if (start == null || end == null || end <= start || !length(clean))
		return { time_zone: 'Local' };
	const sched = { time_zone: 'Local' };
	for (let d in CANONICAL_DAYS)
		if (d in clean)
			sched[d] = { start, end };
	return sched;
};

export function expand_services(categories, services) {
	const out = [];
	for (let cat in categories ?? [])
		for (let svc in CATEGORY_SERVICES[cat] ?? [])
			if (!(svc in out))
				push(out, svc);
	for (let svc in services ?? [])
		if (!(svc in out))
			push(out, svc);
	return sort(out);
};

export function safesearch_object(enabled, engines) {
	const list = clean_tokens(engines, /^[a-z0-9_]+$/);
	const all = !length(list);
	const out = { enabled: enabled == true };
	for (let k in SAFESEARCH_KEYS)
		out[k] = enabled == true && (all || (k in list));
	return out;
};

export function read_config(c) {
	if (!c)
		c = cursor();
	const s = c.get_all('milkflint', 'contentfilter') ?? {};
	const global = {
		configured: s['.type'] != null,
		enabled: s.enabled == '1',
		preset: s.preset ?? 'custom',
		adult: s.adult == '1',
		malware: s.malware == '1',
		ads: s.ads == '1',
		safesearch: s.safesearch == '1',
		safesearch_engines: clean_tokens(s.safesearch_engine, /^[a-z0-9_]+$/),
		categories: clean_tokens(s.category, /^[a-z0-9_-]+$/),
		services: clean_tokens(s.service, /^[a-z0-9_-]+$/),
		block_domains: clean_domains(s.block_domain),
		allow_domains: clean_domains(s.allow_domain),
		lists: clean_tokens(s.list, /^[a-z0-9_-]+$/),
		schedule_enabled: s.schedule_enabled == '1',
		schedule_days: clean_days(s.schedule_day),
		schedule_start: s.schedule_start ?? '',
		schedule_stop: s.schedule_stop ?? '',
		block_dot: s.block_dot == '1',
		block_doh: s.block_doh == '1',
		block_private_relay: s.block_private_relay == '1',
		enforce_scope: (s.enforce_scope == 'profiles') ? 'profiles' : 'all'
	};
	const profiles = {};
	c.foreach('milkflint', 'cf_profile', (p) => {
		const m = match(p['.name'] ?? '', /^cf_(devctl_[a-z0-9]{4})$/);
		if (!m)
			return;
		profiles[m[1]] = {
			id: p['.name'],
			person_id: m[1],
			enabled: p.enabled == '1',
			preset: p.preset ?? 'custom',
			adult: p.adult == '1',
			malware: p.malware == '1',
			ads: (p.ads == null) ? true : (p.ads == '1'),
			safesearch: p.safesearch == '1',
			safesearch_engines: clean_tokens(p.safesearch_engine, /^[a-z0-9_]+$/),
			categories: clean_tokens(p.category, /^[a-z0-9_-]+$/),
			services: clean_tokens(p.service, /^[a-z0-9_-]+$/),
			block_domains: clean_domains(p.block_domain),
			allow_domains: clean_domains(p.allow_domain),
			schedule_enabled: p.schedule_enabled == '1',
			schedule_days: clean_days(p.schedule_day),
			schedule_start: p.schedule_start ?? '',
			schedule_stop: p.schedule_stop ?? ''
		};
	});
	return { global, profiles };
};

// Deterministic managed lines inserted between MARKER_START and MARKER_END in
// AdGuard Home's user_rules, preserving any rules outside the markers.
export function build_managed_rules(cfg, profiles, person_ips) {
	const lines = [];
	if (cfg.enabled && cfg.block_private_relay) {
		push(lines, '||use-application-dns.net^');
		push(lines, '||mask.icloud.com^');
		push(lines, '||mask-h2.icloud.com^');
	}
	if (cfg.enabled) {
		for (let d in cfg.block_domains)
			push(lines, `||${d}^`);
		for (let d in cfg.allow_domains)
			push(lines, `@@||${d}^`);
	}
	const pids = sort(keys(profiles ?? {}));
	for (let pid in pids) {
		const p = profiles[pid];
		if (!p?.enabled)
			continue;
		const ips = sort(person_ips?.[pid] ?? []);
		if (!length(ips))
			continue;
		for (let d in p.block_domains)
			for (let ip in ips)
				push(lines, `||${d}^$client=${ip}`);
		for (let d in p.allow_domains)
			for (let ip in ips)
				push(lines, `@@||${d}^$client=${ip}`);
	}
	return lines;
};

export function merge_user_rules(existing_rules, managed_lines) {
	const out = [];
	let inside = false;
	for (let r in as_list(existing_rules)) {
		if (r == MARKER_START) {
			inside = true;
			continue;
		}
		if (r == MARKER_END) {
			inside = false;
			continue;
		}
		if (!inside && type(r) == 'string' && trim(r) != '')
			push(out, r);
	}
	if (length(managed_lines)) {
		push(out, MARKER_START);
		for (let l in managed_lines)
			push(out, l);
		push(out, MARKER_END);
	}
	return out;
};

const CURATED_LISTS_BY_URL = (() => {
	const m = {};
	for (let k, v in CURATED_LISTS)
		m[v.url] = v;
	return m;
})();

function sync_lists(agh, cfg, api_s) {
	const status = agh.api('GET', '/control/filtering/status', null, api_s);
	if (type(status) != 'object')
		return { ok: false, active_lists: 0, rules_changed: false, existing_rules: [] };

	const desired = {};
	if (cfg.enabled)
		for (let id in cfg.lists)
			if (CURATED_LISTS[id])
				desired[CURATED_LISTS[id].url] = CURATED_LISTS[id];

	const current_by_url = {};
	let active_lists = 0;
	for (let f in status.filters ?? []) {
		const is_managed = index(f.name ?? '', LIST_PREFIX) == 0 || (f.url && CURATED_LISTS_BY_URL[f.url] != null);
		if (f.url)
			current_by_url[f.url] = f;
		if (is_managed) {
			const want = desired[f.url];
			if (!want) {
				agh.api('POST', '/control/filtering/remove_url', { url: f.url, whitelist: false }, api_s);
			}
			else {
				if (!f.enabled || f.name != want.name)
					agh.api('POST', '/control/filtering/set_url', {
						url: f.url,
						whitelist: false,
						data: { name: want.name, url: want.url, enabled: true }
					}, api_s);
				active_lists++;
			}
		}
	}
	for (let url, want in desired) {
		if (!current_by_url[url]) {
			if (agh.api('POST', '/control/filtering/add_url', { name: want.name, url: want.url, whitelist: false }, api_s))
				active_lists++;
		}
	}
	return { ok: true, active_lists, existing_rules: status.user_rules ?? [] };
}

export function sync_global_and_lists(agh, cfg, profiles, person_ips, api_s) {
	const lists_res = sync_lists(agh, cfg, api_s);
	if (!lists_res.ok)
		return { ok: false, active_lists: 0 };

	const managed = build_managed_rules(cfg, profiles, person_ips);
	const merged = merge_user_rules(lists_res.existing_rules, managed);

	if (cfg.enabled) {
		agh.api('POST', cfg.adult ? '/control/parental/enable' : '/control/parental/disable', null, api_s);
		agh.api('POST', cfg.malware ? '/control/safebrowsing/enable' : '/control/safebrowsing/disable', null, api_s);
		agh.api('PUT', '/control/safesearch/settings', safesearch_object(cfg.safesearch, cfg.safesearch_engines), api_s);
		agh.api('POST', '/control/filtering/config', {
			enabled: cfg.ads || lists_res.active_lists > 0 || length(merged) > 0,
			interval: 24
		}, api_s);
		agh.api('PUT', '/control/blocked_services/update', {
			ids: expand_services(cfg.categories, cfg.services),
			schedule: build_schedule(cfg.schedule_enabled, cfg.schedule_days, cfg.schedule_start, cfg.schedule_stop)
		}, api_s);
	} else if (cfg.configured) {
		agh.api('POST', '/control/parental/disable', null, api_s);
		agh.api('POST', '/control/safebrowsing/disable', null, api_s);
		agh.api('PUT', '/control/safesearch/settings', safesearch_object(false, []), api_s);
		agh.api('POST', '/control/filtering/config', { enabled: length(merged) > 0, interval: 24 }, api_s);
		agh.api('PUT', '/control/blocked_services/update', { ids: [], schedule: { time_zone: 'Local' } }, api_s);
	}

	if (sprintf('%J', lists_res.existing_rules) != sprintf('%J', merged))
		agh.api('POST', '/control/filtering/set_rules', { rules: merged }, api_s);

	return { ok: true, active_lists: lists_res.active_lists, managed_rules: length(managed) };
};

// Phase 2 nftables anti-bypass rules embedded in table inet milkflint_adguardhome.
// Forward filter priority filter - 5 runs before fw4 flow offload so normal
// flows stay hardware/WED-accelerated while port 853 and known DoH resolvers
// are rejected before offloading.
export function enforcement_rules(cfg, profile_ips) {
	if (!cfg?.enabled || (!cfg.block_dot && !cfg.block_doh))
		return '';
	const scope_profiles = cfg.enforce_scope == 'profiles';
	const v4 = uniq(filter(profile_ips ?? [], (a) => index(a, ':') < 0));
	const v6 = uniq(filter(profile_ips ?? [], (a) => index(a, ':') >= 0));
	if (scope_profiles && !length(v4) && !length(v6))
		return '';

	let text = '';
	if (scope_profiles) {
		text += '\tset cf_v4 {\n\t\ttype ipv4_addr\n' +
			(length(v4) ? `\t\telements = { ${join(', ', v4)} }\n` : '') + '\t}\n';
		text += '\tset cf_v6 {\n\t\ttype ipv6_addr\n' +
			(length(v6) ? `\t\telements = { ${join(', ', v6)} }\n` : '') + '\t}\n';
	}
	if (cfg.block_doh) {
		text += '\tset cf_doh4 {\n\t\ttype ipv4_addr\n\t\tflags interval\n\t\tauto-merge\n' +
			`\t\telements = { ${join(', ', DOH_IPV4)} }\n\t}\n`;
		text += '\tset cf_doh6 {\n\t\ttype ipv6_addr\n\t\tflags interval\n\t\tauto-merge\n' +
			`\t\telements = { ${join(', ', DOH_IPV6)} }\n\t}\n`;
	}

	text += '\tchain cf_enforce {\n\t\ttype filter hook forward priority filter - 5; policy accept;\n';
	const match_src4 = scope_profiles ? 'ip saddr @cf_v4' : 'iifname @home';
	const match_src6 = scope_profiles ? 'ip6 saddr @cf_v6' : 'iifname @home';
	if (cfg.block_dot) {
		if (!scope_profiles) {
			text += '\t\tiifname @home meta l4proto { tcp, udp } th dport 853 counter reject with icmpx admin-prohibited comment "MilkFlint: block encrypted DNS bypass (DoT/DoQ)"\n';
		}
		else {
			if (length(v4))
				text += '\t\tip saddr @cf_v4 meta l4proto { tcp, udp } th dport 853 counter reject with icmpx admin-prohibited comment "MilkFlint: block encrypted DNS bypass (DoT/DoQ)"\n';
			if (length(v6))
				text += '\t\tip6 saddr @cf_v6 meta l4proto { tcp, udp } th dport 853 counter reject with icmpx admin-prohibited comment "MilkFlint: block encrypted DNS bypass (DoT/DoQ)"\n';
		}
	}
	if (cfg.block_doh) {
		if (!scope_profiles || length(v4))
			text += `\t\t${match_src4} ip daddr @cf_doh4 meta l4proto { tcp, udp } th dport 443 counter reject with icmpx admin-prohibited comment "MilkFlint: block DoH IPv4 resolver bypass"\n`;
		if (!scope_profiles || length(v6))
			text += `\t\t${match_src6} ip6 daddr @cf_doh6 meta l4proto { tcp, udp } th dport 443 counter reject with icmpx admin-prohibited comment "MilkFlint: block DoH IPv6 resolver bypass"\n`;
	}
	return text + '\t}\n';
};
