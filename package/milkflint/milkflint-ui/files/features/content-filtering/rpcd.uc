// Report AdGuard Home status and blocked requests. Save profile and
// list changes in UCI, then signal the monitor to apply them.
'use strict';

import { readfile, writefile, mkdir, stat } from 'fs';
import { cursor } from 'uci';
import * as agh from '/usr/libexec/milkflint/adguardhome.uc';
import * as cf from '/usr/libexec/milkflint/content-filter.uc';

const API_S = 3;
const PERSON_ID = /^devctl_[a-z0-9]{4}$/;
const FILTERED_REASONS = /^Filtered/;

function signal_monitor() {
	const svc = agh.ubus_call('service', 'list', { name: 'milkflint-adguardhome' });
	const mon = svc?.['milkflint-adguardhome']?.instances?.monitor;
	if (mon?.running && mon?.pid > 1)
		system(`kill -HUP ${int(mon.pid)} 2>/dev/null`);
}

function adguard_readiness() {
	const c = cursor();
	const installed = agh.installed();
	const enabled = c.get('adguardhome', 'config', 'enabled') == '1';
	const st = agh.read_state();
	const active = {};
	c.foreach('firewall', 'redirect', (r) => {
		const name = r.src == 'lan' ? 'milkflint_dns_intercept' : `milkflint_dns_intercept_${r.src}`;
		const proto = type(r.proto) == 'array' ? r.proto : split(r.proto ?? '', /[ \t]+/);
		if (r['.name'] == name && r.src_dport == '53' && r.target == 'DNAT' &&
		    'tcp' in proto && 'udp' in proto && r.dest_ip == null && (r.dest_port ?? '53') == '53' &&
		    r.src_ip == null && r.src_mac == null && r.src_port == null && r.src_dip == null &&
		    (r.enabled ?? '1') in [ '1', 'true', 'on', 'yes', 'enabled' ])
			active[r.src] = true;
	});
	let intercept = true;
	c.foreach('firewall', 'zone', (z) => {
		if (z.name in [ 'lan', 'guest', 'guest2', 'guest3', 'wg_in' ] && !active[z.name] &&
		    (z.enabled ?? '1') in [ '1', 'true', 'on', 'yes', 'enabled' ])
			intercept = false;
	});
	return {
		installed,
		enabled,
		state: st?.state ?? null,
		answered: st?.answered == true,
		intercept,
		sync: st?.contentfilter ?? null
	};
}

function person_ip_map(c) {
	const out = {};
	const name_by_ip = {};
	c.foreach('milkflint', 'person', (p) => {
		const id = p['.name'];
		if (!match(id ?? '', PERSON_ID))
			return;
		const macs = map(cf.as_list(p.device), lc);
		const ips = length(macs) ? agh.addresses_of(macs) : [];
		out[id] = ips;
		for (let ip in ips)
			name_by_ip[ip] = { id, name: p.name ?? id };
	});
	return { by_person: out, by_ip: name_by_ip };
}

function cached_catalog() {
	const s = stat(cf.CATALOG_CACHE);
	if (s && time() - s.mtime < cf.CATALOG_TTL_S) {
		try {
			const c = json(readfile(cf.CATALOG_CACHE) ?? 'null');
			if (type(c?.services) == 'array' && length(c.services))
				return { ...c, cached: true };
		}
		catch (e) {
		}
	}
	const raw = agh.api('GET', '/control/blocked_services/all', null, API_S);
	if (type(raw?.blocked_services) == 'array' && length(raw.blocked_services)) {
		const groups = [];
		const seen_groups = {};
		const services = [];
		for (let svc in raw.blocked_services) {
			if (!svc?.id)
				continue;
			const gid = svc.group_id ?? 'other';
			push(services, {
				id: svc.id,
				name: svc.name ?? svc.id,
				group_id: gid
			});
			if (!seen_groups[gid]) {
				seen_groups[gid] = true;
				push(groups, { id: gid, name: gid });
			}
		}
		for (let g in raw.groups ?? []) {
			if (!g?.id)
				continue;
			for (let out_g in groups)
				if (out_g.id == g.id && g.name)
					out_g.name = g.name;
		}
		const payload = { groups, services, source: 'adguardhome' };
		mkdir('/var/run/milkflint', 0o755);
		agh.write_atomic(cf.CATALOG_CACHE, sprintf('%J', payload), 0o644);
		return { ...payload, cached: false };
	}
	return { ...cf.FALLBACK_CATALOG, source: 'fallback', cached: false };
}

function uci_list_add(section, option, val) {
	const c = cursor();
	const cur = cf.as_list(c.get('milkflint', section, option));
	if (!(val in cur)) {
		push(cur, val);
		c.set('milkflint', section, option, cur);
	}
	return c;
}

function uci_list_remove(section, option, val) {
	const c = cursor();
	const cur = cf.as_list(c.get('milkflint', section, option));
	const next = filter(cur, (x) => lc(x) != lc(val));
	if (length(next) != length(cur)) {
		if (length(next))
			c.set('milkflint', section, option, next);
		else
			c.delete('milkflint', section, option);
	}
	return c;
}

function ensure_quick_section(section, pid) {
	const c = cursor();
	if (!c.get_all('milkflint', section)) {
		c.set('milkflint', section, pid ? 'cf_profile' : 'contentfilter');
		c.set('milkflint', section, 'enabled', '1');
		if (pid) {
			// Seed global protections when creating a profile on the fly so quick allow/block never strips active filters.
			const g = c.get_all('milkflint', 'contentfilter');
			if (g?.enabled == '1') {
				for (let opt in [
					'preset', 'adult', 'malware', 'ads', 'safesearch', 'safesearch_engine',
					'category', 'service', 'schedule_enabled', 'schedule_day', 'schedule_start', 'schedule_stop'
				]) {
					if (g[opt] != null)
						c.set('milkflint', section, opt, g[opt]);
				}
			}
		}
		c.commit('milkflint');
	}
}

const methods = {
	status: {
		call: function() {
			const c = cursor();
			const ready = adguard_readiness();
			const parsed = cf.read_config(c);
			const people = person_ip_map(c);
			let stats_today = null;
			if (ready.enabled && ready.state == 'active') {
				const st = agh.api('GET', '/control/stats', null, API_S);
				if (type(st) == 'object') {
					stats_today = {
						queries: st.num_dns_queries ?? 0,
						blocked: (st.num_blocked_filtering ?? 0) + (st.num_replaced_safebrowsing ?? 0) + (st.num_replaced_parental ?? 0)
					};
				}
			}
			return {
				ready,
				stats_today,
				config: parsed.global,
				profiles: parsed.profiles,
				person_ips: people.by_person,
				curated_lists: [
					cf.CURATED_LISTS.adult,
					cf.CURATED_LISTS.gambling,
					cf.CURATED_LISTS.malware,
					cf.CURATED_LISTS.ads,
					cf.CURATED_LISTS.doh_bypass
				]
			};
		}
	},

	catalog: {
		call: function() {
			return cached_catalog();
		}
	},

	check_host: {
		args: { domain: 'domain', person_id: 'person_id' },
		call: function(req) {
			const domain = cf.normalize_domain(req.args?.domain);
			if (!domain)
				return { ok: false, error: 'Enter a valid domain name such as example.com.' };
			const pid = req.args?.person_id;
			if (pid != null && pid != '' && !match(pid, PERSON_ID))
				return { ok: false, error: 'Invalid profile id.' };

			const readiness = adguard_readiness();
			if (!readiness.enabled || readiness.state != 'active')
				return { ok: false, error: 'AdGuard Home must be running to test live DNS rules.' };

			let client_q = '';
			if (pid) {
				const ips = person_ip_map(cursor()).by_person[pid] ?? [];
				const preferred = filter(ips, (a) => index(a, ':') < 0)[0] ?? ips[0];
				if (preferred)
					client_q = `&client=${replace(preferred, ':', '%3A')}`;
			}
			const r = agh.api('GET', `/control/filtering/check_host?name=${domain}${client_q}`, null, API_S);
			if (type(r) != 'object')
				return { ok: false, error: 'AdGuard Home did not answer the domain check.' };
			// 1.0 dropped filter_id and rule. The applied rule is rules[0]
			// (filter_list_id + text). Keep the old names for the page.
			const rules = type(r.rules) == 'array' ? r.rules : [];
			const first = length(rules) ? rules[0] : null;
			return {
				ok: true,
				domain,
				reason: r.reason ?? 'NotFilteredNotFound',
				rule: first?.text ?? r.rule ?? null,
				service_name: r.service_name ?? null,
				filter_id: first?.filter_list_id ?? r.filter_id ?? null
			};
		}
	},

	querylog: {
		args: { search: 'search', person_id: 'person_id', limit: 100 },
		call: function(req) {
			const search = lc(trim(req.args?.search ?? ''));
			if (length(search) > 120 || match(search, /[\r\n\0]/))
				return { ok: false, error: 'Invalid search filter.' };
			const pid = req.args?.person_id;
			if (pid != null && pid != '' && !match(pid, PERSON_ID))
				return { ok: false, error: 'Invalid profile id.' };
			let limit = +(req.args?.limit ?? 60);
			if (limit < 1) limit = 20;
			if (limit > 100) limit = 100;

			const readiness = adguard_readiness();
			if (!readiness.enabled || readiness.state != 'active')
				return { ok: false, error: 'AdGuard Home is not active.' };

			const people = person_ip_map(cursor());
			const filter_ips = pid ? (people.by_person[pid] ?? []) : null;
			const raw = agh.api('GET', '/control/querylog?limit=250', null, API_S);
			if (type(raw?.data) != 'array')
				return { ok: false, error: 'AdGuard Home did not return a query log.' };

			const items = [];
			for (let e in raw.data) {
				if (length(items) >= limit)
					break;
				const reason = e.reason ?? '';
				if (!match(reason, FILTERED_REASONS))
					continue;
				const client_ip = e.client ?? '';
				if (filter_ips && !(client_ip in filter_ips))
					continue;
				const host = e.question?.name ?? '';
				const who = people.by_ip[client_ip] ?? null;
				const cname = e.client_info?.name ?? who?.name ?? client_ip;
				if (search != '' && index(lc(host), search) < 0 && index(lc(cname), search) < 0 && index(lc(client_ip), search) < 0)
					continue;
				push(items, {
					time: e.time ?? '',
					domain: host,
					client_ip,
					client_name: cname,
					person_id: who?.id ?? null,
					reason,
					rule: e.rules?.[0]?.text ?? e.rule ?? null,
					service_name: e.service_name ?? null
				});
			}
			return { ok: true, items };
		}
	},

	quick_allow: {
		args: { domain: 'domain', person_id: 'person_id' },
		call: function(req) {
			const domain = cf.normalize_domain(req.args?.domain);
			if (!domain)
				return { ok: false, error: 'Enter a valid domain name.' };
			const pid = req.args?.person_id;
			if (pid != null && pid != '' && !match(pid, PERSON_ID))
				return { ok: false, error: 'Invalid profile id.' };

			const section = pid ? `cf_${pid}` : 'contentfilter';
			ensure_quick_section(section, pid);
			const c2 = uci_list_remove(section, 'block_domain', domain);
			c2.commit('milkflint');
			const c3 = uci_list_add(section, 'allow_domain', domain);
			c3.commit('milkflint');
			signal_monitor();
			return { ok: true, domain, section };
		}
	},

	quick_block: {
		args: { domain: 'domain', person_id: 'person_id' },
		call: function(req) {
			const domain = cf.normalize_domain(req.args?.domain);
			if (!domain)
				return { ok: false, error: 'Enter a valid domain name.' };
			const pid = req.args?.person_id;
			if (pid != null && pid != '' && !match(pid, PERSON_ID))
				return { ok: false, error: 'Invalid profile id.' };

			const section = pid ? `cf_${pid}` : 'contentfilter';
			ensure_quick_section(section, pid);
			const c2 = uci_list_remove(section, 'allow_domain', domain);
			c2.commit('milkflint');
			const c3 = uci_list_add(section, 'block_domain', domain);
			c3.commit('milkflint');
			signal_monitor();
			return { ok: true, domain, section };
		}
	},

	refresh_lists: {
		call: function() {
			const readiness = adguard_readiness();
			if (!readiness.enabled || readiness.state != 'active')
				return { ok: false, error: 'AdGuard Home is not active.' };
			const r = agh.api('POST', '/control/filtering/refresh', { whitelist: false }, 8);
			if (r == null)
				return { ok: false, error: 'Filter list refresh did not complete in time.' };
			signal_monitor();
			return { ok: true, updated: r.updated ?? 0 };
		}
	},

	sync: {
		call: function() {
			signal_monitor();
			return { ok: true };
		}
	}
};

return { 'milkflint.contentfilter': methods };
