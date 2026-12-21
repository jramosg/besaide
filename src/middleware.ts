import { defineMiddleware } from 'astro:middleware';

type RateLimitStore = Map<string, number[]>;
// In-memory store for rate limiting: IP -> array of timestamps
const rateLimitStore: RateLimitStore = new Map();

const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX_REQUESTS =
	Number(import.meta.env.RATE_LIMIT_MAX_REQUESTS) || 5;
const RATE_LIMITED_PATHS = ['/api/contact', '/api/membership', '/_actions/'];
const SAME_ORIGIN_POST_PATHS = [
	'/api/contact',
	'/api/membership',
	'/_actions/'
];
const ALLOWED_ORIGINS = new Set([
	'https://besaide.eus',
	'https://www.besaide.eus'
]);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

// Periodic cleanup to prevent memory leaks
// Remove IPs with no recent activity
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
setInterval(() => {
	const now = Date.now();
	for (const [ip, timestamps] of rateLimitStore.entries()) {
		// Remove IPs where all timestamps are older than the window
		const validTimestamps = timestamps.filter(
			ts => now - ts < RATE_LIMIT_WINDOW_MS
		);
		if (validTimestamps.length === 0) rateLimitStore.delete(ip);
	}
}, CLEANUP_INTERVAL_MS);

const matchesPath = (pathname: string, paths: string[]) =>
	paths.some(path => pathname === path || pathname.startsWith(path));

export const getHeaderOrigin = (headerValue: string | null) => {
	if (!headerValue) return null;

	try {
		const parsed = new URL(headerValue);
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
			return null;
		}
		return parsed.origin === 'null' ? null : parsed.origin;
	} catch {
		return null;
	}
};

const isLoopbackOrigin = (origin: string) => {
	try {
		const parsed = new URL(origin);
		return (
			(parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
			LOOPBACK_HOSTS.has(parsed.hostname)
		);
	} catch {
		return false;
	}
};

const isAllowedOrigin = (
	origin: string,
	allowedOrigins: ReadonlySet<string>,
	isDev: boolean
) => allowedOrigins.has(origin) || (isDev && isLoopbackOrigin(origin));

export const isAllowedRequestOrigin = (
	request: Request,
	requestOrigin: string,
	isDev = import.meta.env.DEV
) => {
	const allowedOrigins = new Set(ALLOWED_ORIGINS);
	const normalizedRequestOrigin = getHeaderOrigin(requestOrigin);
	if (
		normalizedRequestOrigin &&
		isAllowedOrigin(normalizedRequestOrigin, ALLOWED_ORIGINS, isDev)
	) {
		allowedOrigins.add(normalizedRequestOrigin);
	}

	const rawOrigin = request.headers.get('origin');
	if (rawOrigin !== null) {
		const parsedOrigin = getHeaderOrigin(rawOrigin);
		return (
			parsedOrigin !== null &&
			isAllowedOrigin(parsedOrigin, allowedOrigins, isDev)
		);
	}

	const refererOrigin = getHeaderOrigin(request.headers.get('referer'));
	return (
		refererOrigin !== null &&
		isAllowedOrigin(refererOrigin, allowedOrigins, isDev)
	);
};

export const onRequest = defineMiddleware((context, next) => {
	const { pathname } = context.url;

	if (
		context.request.method === 'POST' &&
		matchesPath(pathname, SAME_ORIGIN_POST_PATHS) &&
		!isAllowedRequestOrigin(context.request, context.url.origin)
	) {
		return new Response('Forbidden', {
			status: 403,
			headers: {
				'Content-Type': 'text/plain'
			}
		});
	}

	if (matchesPath(pathname, RATE_LIMITED_PATHS)) {
		const clientIP = context.clientAddress;

		// Get or initialize the timestamps array for this IP
		let timestamps = rateLimitStore.get(clientIP) || [];

		// Remove timestamps older than the window
		const now = Date.now();
		timestamps = timestamps.filter(ts => now - ts < RATE_LIMIT_WINDOW_MS);

		// Check if rate limit exceeded
		if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
			return new Response('Too many requests. Please try again later.', {
				status: 429,
				headers: {
					'Content-Type': 'text/plain',
					'Retry-After': Math.ceil(RATE_LIMIT_WINDOW_MS / 1000).toString()
				}
			});
		}

		// Add current timestamp
		timestamps.push(now);
		rateLimitStore.set(clientIP, timestamps);
	}

	// Proceed with the request
	return next();
});
