import { isIP } from 'node:net';

export const DEFAULT_RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
export const DEFAULT_RATE_LIMIT_MAX_REQUESTS = 5;
export const DEFAULT_RATE_LIMIT_MAX_ENTRIES = 10_000;
export const DEFAULT_CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

export interface TrustedProxyCidr {
	version: 4 | 6;
	network: bigint;
	mask: bigint;
}

export interface ClientIpConfig {
	trustedProxyHeader?: string;
	trustedProxies?: TrustedProxyCidr[];
}

export interface RateLimiterOptions {
	windowMs?: number;
	maxRequests?: number;
	maxEntries?: number;
	cleanupIntervalMs?: number;
	enableCleanupTimer?: boolean;
}

export interface RateLimitCheckResult {
	allowed: boolean;
	retryAfterSeconds: number;
}

export const parsePositiveInt = (
	value: string | number | undefined,
	fallback: number
): number => {
	const parsed = typeof value === 'number' ? value : Number(value);
	if (!Number.isFinite(parsed) || parsed < 1) return fallback;
	return Math.floor(parsed);
};

export const normalizeIp = (raw: string | null | undefined): string | null => {
	if (!raw) return null;

	let value = raw.trim();
	if (!value) return null;

	// Strip optional surrounding quotes
	if (
		(value.startsWith('"') && value.endsWith('"')) ||
		(value.startsWith("'") && value.endsWith("'"))
	) {
		value = value.slice(1, -1).trim();
	}

	// Unwrap bracketed IPv6 with optional port: [2001:db8::1]:443 or [2001:db8::1]
	if (value.startsWith('[')) {
		const closingIndex = value.indexOf(']');
		if (closingIndex === -1) return null;
		const afterBracket = value.slice(closingIndex + 1);
		if (afterBracket && !/^:\d+$/.test(afterBracket)) return null;
		value = value.slice(1, closingIndex);
	} else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(value)) {
		// Strip port from IPv4:port
		value = value.slice(0, value.lastIndexOf(':'));
	}

	// Strip IPv6 zone identifier (e.g. fe80::1%eth0)
	const zoneIndex = value.indexOf('%');
	if (zoneIndex !== -1) {
		value = value.slice(0, zoneIndex);
	}

	value = value.toLowerCase();

	// Unwrap IPv4-mapped IPv6 addresses (::ffff:127.0.0.1 -> 127.0.0.1)
	if (value.startsWith('::ffff:')) {
		const mappedIpv4 = value.slice('::ffff:'.length);
		if (isIP(mappedIpv4) === 4) {
			return mappedIpv4;
		}
	}

	return isIP(value) !== 0 ? value : null;
};

const ipv4ToBigInt = (ip: string): bigint => {
	const parts = ip.split('.').map(Number);
	return (
		(BigInt(parts[0]) << 24n) |
		(BigInt(parts[1]) << 16n) |
		(BigInt(parts[2]) << 8n) |
		BigInt(parts[3])
	);
};

const ipv6ToBigInt = (ip: string): bigint | null => {
	let working = ip;

	// Handle embedded IPv4 suffix in IPv6 (e.g. 64:ff9b::192.0.2.33)
	const lastColon = working.lastIndexOf(':');
	const tail = lastColon !== -1 ? working.slice(lastColon + 1) : '';
	if (tail.includes('.')) {
		if (isIP(tail) !== 4) return null;
		const v4 = ipv4ToBigInt(tail);
		const hi = Number((v4 >> 16n) & 0xffffn).toString(16);
		const lo = Number(v4 & 0xffffn).toString(16);
		working = `${working.slice(0, lastColon)}:${hi}:${lo}`;
	}

	const halves = working.split('::');
	if (halves.length > 2) return null;

	const left = halves[0] ? halves[0].split(':') : [];
	const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];

	const missing = 8 - (left.length + right.length);
	if (halves.length === 2 && missing < 0) return null;
	if (halves.length === 1 && left.length !== 8) return null;

	const groups =
		halves.length === 2
			? [...left, ...Array(missing).fill('0'), ...right]
			: left;

	let result = 0n;
	for (const group of groups) {
		const num = Number.parseInt(group, 16);
		if (Number.isNaN(num) || num < 0 || num > 0xffff) return null;
		result = (result << 16n) | BigInt(num);
	}
	return result;
};

const buildMask = (bits: number, prefixLength: number): bigint => {
	if (prefixLength === 0) return 0n;
	const full = (1n << BigInt(bits)) - 1n;
	return (full << BigInt(bits - prefixLength)) & full;
};

export const parseTrustedProxyEntry = (
	entry: string
): TrustedProxyCidr | null => {
	const trimmed = entry.trim();
	if (!trimmed) return null;

	const slashIndex = trimmed.indexOf('/');
	const ipPart = slashIndex === -1 ? trimmed : trimmed.slice(0, slashIndex);
	const prefixPart = slashIndex === -1 ? null : trimmed.slice(slashIndex + 1);

	const normalized = normalizeIp(ipPart);
	if (!normalized) return null;

	const version = isIP(normalized);
	if (version !== 4 && version !== 6) return null;

	const totalBits = version === 4 ? 32 : 128;
	const prefixLength =
		prefixPart === null ? totalBits : Number.parseInt(prefixPart, 10);

	if (
		!Number.isInteger(prefixLength) ||
		prefixLength < 0 ||
		prefixLength > totalBits ||
		(prefixPart !== null && String(prefixLength) !== prefixPart.trim())
	) {
		return null;
	}

	const ipValue =
		version === 4 ? ipv4ToBigInt(normalized) : ipv6ToBigInt(normalized);
	if (ipValue === null) return null;

	const mask = buildMask(totalBits, prefixLength);
	return {
		version,
		network: ipValue & mask,
		mask
	};
};

export const parseTrustedProxies = (
	raw: string | undefined
): TrustedProxyCidr[] => {
	if (!raw) return [];
	return raw
		.split(',')
		.map(parseTrustedProxyEntry)
		.filter((entry): entry is TrustedProxyCidr => entry !== null);
};

export const isTrustedProxy = (
	ip: string,
	trustedProxies: readonly TrustedProxyCidr[]
): boolean => {
	if (trustedProxies.length === 0) return false;

	const normalized = normalizeIp(ip);
	if (!normalized) return false;

	const version = isIP(normalized);
	if (version !== 4 && version !== 6) return false;

	const ipValue =
		version === 4 ? ipv4ToBigInt(normalized) : ipv6ToBigInt(normalized);
	if (ipValue === null) return false;

	return trustedProxies.some(
		cidr => cidr.version === version && (ipValue & cidr.mask) === cidr.network
	);
};

export const extractClientIp = (
	request: Request,
	fallbackClientAddress: string | null | undefined,
	config: ClientIpConfig = {}
): string => {
	const headerName = config.trustedProxyHeader?.trim().toLowerCase();
	if (headerName && headerName !== 'x-forwarded-for') {
		const headerIp = normalizeIp(request.headers.get(headerName));
		if (headerIp) return headerIp;
	}

	const forwardedFor = request.headers.get('x-forwarded-for');
	if (forwardedFor) {
		const rawEntries = forwardedFor.split(',');
		const trustedProxies = config.trustedProxies ?? [];
		let lastValidTrustedIp: string | null = null;

		for (let i = rawEntries.length - 1; i >= 0; i--) {
			const candidate = normalizeIp(rawEntries[i]);
			if (!candidate) {
				// Stop on malformed rightmost entries so attackers cannot bypass
				// by appending garbage after a spoofed IP.
				break;
			}
			if (!isTrustedProxy(candidate, trustedProxies)) {
				return candidate;
			}
			lastValidTrustedIp = candidate;
		}

		if (lastValidTrustedIp) {
			return lastValidTrustedIp;
		}
	}

	return normalizeIp(fallbackClientAddress) ?? 'unknown';
};

export class BoundedRateLimitStore {
	readonly store: Map<string, number[]> = new Map();
	readonly windowMs: number;
	readonly maxRequests: number;
	readonly maxEntries: number;
	private cleanupTimer: ReturnType<typeof setInterval> | null = null;

	constructor(options: RateLimiterOptions = {}) {
		this.windowMs = parsePositiveInt(
			options.windowMs,
			DEFAULT_RATE_LIMIT_WINDOW_MS
		);
		this.maxRequests = parsePositiveInt(
			options.maxRequests,
			DEFAULT_RATE_LIMIT_MAX_REQUESTS
		);
		this.maxEntries = parsePositiveInt(
			options.maxEntries,
			DEFAULT_RATE_LIMIT_MAX_ENTRIES
		);

		if (options.enableCleanupTimer !== false) {
			const intervalMs = parsePositiveInt(
				options.cleanupIntervalMs,
				DEFAULT_CLEANUP_INTERVAL_MS
			);
			this.cleanupTimer = setInterval(() => {
				this.cleanup();
			}, intervalMs);
			this.cleanupTimer.unref?.();
		}
	}

	get size(): number {
		return this.store.size;
	}

	check(clientIp: string, now: number = Date.now()): RateLimitCheckResult {
		const existing = this.store.get(clientIp);
		const validTimestamps = existing
			? existing.filter(ts => now - ts < this.windowMs)
			: [];

		if (validTimestamps.length >= this.maxRequests) {
			// Refresh filtered timestamps so expired ones are dropped
			this.store.delete(clientIp);
			this.store.set(clientIp, validTimestamps);
			return {
				allowed: false,
				retryAfterSeconds: Math.ceil(this.windowMs / 1000)
			};
		}

		if (existing !== undefined) {
			// Refresh LRU position for existing key
			this.store.delete(clientIp);
		} else {
			this.evictIfNeeded(now);
		}

		validTimestamps.push(now);
		this.store.set(clientIp, validTimestamps);

		return {
			allowed: true,
			retryAfterSeconds: Math.ceil(this.windowMs / 1000)
		};
	}

	cleanup(now: number = Date.now()): void {
		for (const [ip, timestamps] of this.store.entries()) {
			const validTimestamps = timestamps.filter(ts => now - ts < this.windowMs);
			if (validTimestamps.length === 0) {
				this.store.delete(ip);
			} else if (validTimestamps.length !== timestamps.length) {
				this.store.set(ip, validTimestamps);
			}
		}
	}

	clear(): void {
		this.store.clear();
	}

	destroy(): void {
		if (this.cleanupTimer) {
			clearInterval(this.cleanupTimer);
			this.cleanupTimer = null;
		}
		this.store.clear();
	}

	private evictIfNeeded(now: number): void {
		if (this.store.size < this.maxEntries) return;

		// Entries are ordered by most recent activity, so expired entries sit at the front.
		for (const [ip, timestamps] of this.store.entries()) {
			const latest = timestamps[timestamps.length - 1];
			if (latest === undefined || now - latest >= this.windowMs) {
				this.store.delete(ip);
			} else {
				break;
			}
		}

		// If still at capacity after removing expired entries, evict oldest entries.
		while (this.store.size >= this.maxEntries) {
			const oldestKey = this.store.keys().next().value;
			if (oldestKey === undefined) break;
			this.store.delete(oldestKey);
		}
	}
}
