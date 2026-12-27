import { defineMiddleware } from 'astro:middleware';
import {
	BoundedRateLimitStore,
	DEFAULT_RATE_LIMIT_MAX_ENTRIES,
	DEFAULT_RATE_LIMIT_MAX_REQUESTS,
	DEFAULT_RATE_LIMIT_WINDOW_MS,
	extractClientIp,
	parsePositiveInt,
	parseTrustedProxies
} from '@/utils/rateLimit';

const getEnv = (key: string): string | undefined => {
	const fromProcess = process.env[key];
	if (fromProcess !== undefined && fromProcess !== '') return fromProcess;
	const fromImportMeta = (import.meta.env as Record<string, unknown>)[key];
	return typeof fromImportMeta === 'string' && fromImportMeta !== ''
		? fromImportMeta
		: undefined;
};

const RATE_LIMIT_WINDOW_MS = DEFAULT_RATE_LIMIT_WINDOW_MS;
const RATE_LIMIT_MAX_REQUESTS = parsePositiveInt(
	getEnv('RATE_LIMIT_MAX_REQUESTS'),
	DEFAULT_RATE_LIMIT_MAX_REQUESTS
);
const RATE_LIMIT_MAX_ENTRIES = parsePositiveInt(
	getEnv('RATE_LIMIT_MAX_ENTRIES'),
	DEFAULT_RATE_LIMIT_MAX_ENTRIES
);
const RATE_LIMITED_PATHS = ['/api/contact', '/api/membership', '/_actions/'];
const SAME_ORIGIN_POST_PATHS = [
	'/api/contact',
	'/api/membership',
	'/_actions/'
];
const ALLOWED_ORIGIN_HOSTS = new Set([
	'besaide.eus',
	'www.besaide.eus',
	'localhost',
	'127.0.0.1',
	'::1'
]);

// Bounded in-memory store for rate limiting: normalized client IP -> timestamps
export const rateLimitStore = new BoundedRateLimitStore({
	windowMs: RATE_LIMIT_WINDOW_MS,
	maxRequests: RATE_LIMIT_MAX_REQUESTS,
	maxEntries: RATE_LIMIT_MAX_ENTRIES
});

const getClientIpConfig = () => ({
	trustedProxyHeader: getEnv('TRUSTED_PROXY_HEADER'),
	trustedProxies: parseTrustedProxies(getEnv('TRUSTED_PROXIES'))
});

const matchesPath = (pathname: string, paths: string[]) =>
	paths.some(path => pathname === path || pathname.startsWith(path));

const getHeaderHost = (headerValue: string | null) => {
	if (!headerValue) return null;

	try {
		return new URL(headerValue).hostname;
	} catch {
		return null;
	}
};

const isAllowedRequestOrigin = (request: Request, requestHost: string) => {
	const originHost = getHeaderHost(request.headers.get('origin'));
	const refererHost = getHeaderHost(request.headers.get('referer'));
	const allowedHosts = new Set([...ALLOWED_ORIGIN_HOSTS, requestHost]);

	return (
		(originHost && allowedHosts.has(originHost)) ||
		(refererHost && allowedHosts.has(refererHost))
	);
};

export const onRequest = defineMiddleware((context, next) => {
	const { pathname } = context.url;

	if (
		context.request.method === 'POST' &&
		matchesPath(pathname, SAME_ORIGIN_POST_PATHS) &&
		!isAllowedRequestOrigin(context.request, context.url.hostname)
	) {
		return new Response('Forbidden', {
			status: 403,
			headers: {
				'Content-Type': 'text/plain'
			}
		});
	}

	if (matchesPath(pathname, RATE_LIMITED_PATHS)) {
		const clientIP = extractClientIp(
			context.request,
			context.clientAddress,
			getClientIpConfig()
		);

		const result = rateLimitStore.check(clientIP);
		if (!result.allowed) {
			return new Response('Too many requests. Please try again later.', {
				status: 429,
				headers: {
					'Content-Type': 'text/plain',
					'Retry-After': result.retryAfterSeconds.toString()
				}
			});
		}
	}

	// Proceed with the request
	return next();
});
