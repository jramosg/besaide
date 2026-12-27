import { describe, expect, it } from 'vitest';
import {
	BoundedRateLimitStore,
	extractClientIp,
	isTrustedProxy,
	normalizeIp,
	parseTrustedProxies
} from '@/utils/rateLimit';

describe('normalizeIp', () => {
	it('normalizes valid IPv4 and IPv6 addresses', () => {
		expect(normalizeIp(' 198.51.100.10 ')).toBe('198.51.100.10');
		expect(normalizeIp('198.51.100.10:54321')).toBe('198.51.100.10');
		expect(normalizeIp('::ffff:198.51.100.10')).toBe('198.51.100.10');
		expect(normalizeIp('::FFFF:127.0.0.1')).toBe('127.0.0.1');
		expect(normalizeIp('2001:DB8::1')).toBe('2001:db8::1');
		expect(normalizeIp('[2001:DB8::1]:443')).toBe('2001:db8::1');
		expect(normalizeIp('fe80::1%eth0')).toBe('fe80::1');
	});

	it('rejects empty or invalid IP strings', () => {
		expect(normalizeIp(null)).toBeNull();
		expect(normalizeIp(undefined)).toBeNull();
		expect(normalizeIp('')).toBeNull();
		expect(normalizeIp('not-an-ip')).toBeNull();
		expect(normalizeIp('198.51.100.1, 127.0.0.1')).toBeNull();
		expect(normalizeIp('[2001:db8::1')).toBeNull();
	});
});

describe('parseTrustedProxies and isTrustedProxy', () => {
	it('matches exact IPs and IPv4/IPv6 CIDRs', () => {
		const proxies = parseTrustedProxies(
			'127.0.0.1/32, ::1/128, 172.16.0.0/12, fc00::/7, invalid-entry'
		);

		expect(proxies).toHaveLength(4);
		expect(isTrustedProxy('127.0.0.1', proxies)).toBe(true);
		expect(isTrustedProxy('::ffff:127.0.0.1', proxies)).toBe(true);
		expect(isTrustedProxy('172.18.0.1', proxies)).toBe(true);
		expect(isTrustedProxy('172.32.0.1', proxies)).toBe(false);
		expect(isTrustedProxy('::1', proxies)).toBe(true);
		expect(isTrustedProxy('fd12:3456::1', proxies)).toBe(true);
		expect(isTrustedProxy('2001:db8::1', proxies)).toBe(false);
		expect(isTrustedProxy('198.51.100.50', proxies)).toBe(false);
	});
});

describe('extractClientIp', () => {
	const makeRequest = (headers: Record<string, string> = {}) =>
		new Request('https://besaide.eus/api/contact', {
			method: 'POST',
			headers
		});

	it('uses the configured single trusted proxy header when present', () => {
		const request = makeRequest({
			'x-real-ip': '203.0.113.42',
			'x-forwarded-for': '198.51.100.1, 127.0.0.1'
		});

		expect(
			extractClientIp(request, '198.51.100.1', {
				trustedProxyHeader: 'x-real-ip'
			})
		).toBe('203.0.113.42');
	});

	it('ignores x-real-ip when trustedProxyHeader is not configured', () => {
		const request = makeRequest({
			'x-real-ip': '203.0.113.42',
			'x-forwarded-for': '198.51.100.1, 127.0.0.1'
		});

		expect(extractClientIp(request, '198.51.100.1')).toBe('127.0.0.1');
	});

	it('extracts the rightmost untrusted hop when trustedProxies are configured', () => {
		const trustedProxies = parseTrustedProxies('127.0.0.1/32, 172.16.0.0/12');
		const request = makeRequest({
			'x-forwarded-for': '1.2.3.4, 198.51.100.77, 172.18.0.1, 127.0.0.1'
		});

		expect(extractClientIp(request, '1.2.3.4', { trustedProxies })).toBe(
			'198.51.100.77'
		);
	});

	it('falls back to socket clientAddress when no forwarding headers are sent', () => {
		const request = makeRequest();
		expect(extractClientIp(request, '::ffff:198.51.100.25')).toBe(
			'198.51.100.25'
		);
	});

	it('stops traversal on malformed rightmost X-Forwarded-For entry', () => {
		const request = makeRequest({
			'x-forwarded-for': '198.51.100.1, not-an-ip'
		});

		expect(extractClientIp(request, '127.0.0.1')).toBe('127.0.0.1');
	});

	it('returns unknown when neither headers nor fallback contain a valid IP', () => {
		const request = makeRequest({ 'x-forwarded-for': 'garbage' });
		expect(extractClientIp(request, 'garbage')).toBe('unknown');
	});
});

describe('BoundedRateLimitStore', () => {
	it('allows requests up to maxRequests and throttles the next within window', () => {
		const store = new BoundedRateLimitStore({
			windowMs: 60_000,
			maxRequests: 5,
			maxEntries: 100,
			enableCleanupTimer: false
		});

		const start = 1_700_000_000_000;
		for (let i = 0; i < 5; i++) {
			expect(store.check('198.51.100.10', start + i * 100)).toEqual({
				allowed: true,
				retryAfterSeconds: 60
			});
		}

		expect(store.check('198.51.100.10', start + 1_000)).toEqual({
			allowed: false,
			retryAfterSeconds: 60
		});

		// Once window expires, requests are allowed again
		expect(store.check('198.51.100.10', start + 61_000)).toEqual({
			allowed: true,
			retryAfterSeconds: 60
		});
	});

	it('evicts expired entries before evicting active entries at capacity', () => {
		const store = new BoundedRateLimitStore({
			windowMs: 60_000,
			maxRequests: 5,
			maxEntries: 3,
			enableCleanupTimer: false
		});

		const start = 1_700_000_000_000;
		store.check('198.51.100.1', start);
		store.check('198.51.100.2', start + 30_000);
		store.check('198.51.100.3', start + 40_000);
		expect(store.size).toBe(3);

		// At start + 65s, .1 is expired while .2 and .3 are still active
		store.check('198.51.100.4', start + 65_000);
		expect(store.size).toBe(3);
		expect(store.store.has('198.51.100.1')).toBe(false);
		expect(store.store.has('198.51.100.2')).toBe(true);
		expect(store.store.has('198.51.100.3')).toBe(true);
		expect(store.store.has('198.51.100.4')).toBe(true);
	});

	it('evicts oldest active entry when at capacity and never exceeds maxEntries under flood', () => {
		const maxEntries = 200;
		const store = new BoundedRateLimitStore({
			windowMs: 60_000,
			maxRequests: 5,
			maxEntries,
			enableCleanupTimer: false
		});

		const start = 1_700_000_000_000;
		for (let i = 0; i < 2_500; i++) {
			const ip = `198.51.${Math.floor(i / 256)}.${i % 256}`;
			store.check(ip, start + i * 10);
			expect(store.size).toBeLessThanOrEqual(maxEntries);
		}

		expect(store.size).toBe(maxEntries);
		// Oldest flooded entries were evicted; newest remain
		expect(store.store.has('198.51.0.0')).toBe(false);
		expect(store.store.has('198.51.9.195')).toBe(true);
	});
});
