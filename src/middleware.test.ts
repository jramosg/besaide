import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('astro:middleware', () => ({
	defineMiddleware: (fn: unknown) => fn
}));

import { onRequest, rateLimitStore } from '@/middleware';

type MiddlewareFn = (
	context: {
		request: Request;
		url: URL;
		clientAddress: string;
	},
	next: () => Promise<Response>
) => Promise<Response> | Response;

const middleware = onRequest as unknown as MiddlewareFn;

const makeContext = ({
	pathname = '/api/contact',
	method = 'POST',
	headers = {},
	clientAddress = '127.0.0.1'
}: {
	pathname?: string;
	method?: string;
	headers?: Record<string, string>;
	clientAddress?: string;
} = {}) => {
	const url = new URL(`https://besaide.eus${pathname}`);
	const request = new Request(url, {
		method,
		headers: {
			host: 'besaide.eus',
			origin: 'https://besaide.eus',
			'content-type': 'application/json',
			...headers
		},
		body: method === 'POST' ? '{}' : undefined
	});

	return { request, url, clientAddress };
};

const okNext = async () => new Response('ok', { status: 200 });

beforeEach(() => {
	rateLimitStore.clear();
	delete process.env.TRUSTED_PROXY_HEADER;
	delete process.env.TRUSTED_PROXIES;
});

afterEach(() => {
	rateLimitStore.clear();
	delete process.env.TRUSTED_PROXY_HEADER;
	delete process.env.TRUSTED_PROXIES;
	vi.restoreAllMocks();
});

describe('middleware rate limiting', () => {
	it('throttles static client IP on the 6th request with 429 and Retry-After', async () => {
		for (let i = 0; i < 5; i++) {
			const res = await middleware(
				makeContext({ clientAddress: '198.51.100.10' }),
				okNext
			);
			expect(res.status).toBe(200);
		}

		const blocked = await middleware(
			makeContext({ clientAddress: '198.51.100.10' }),
			okNext
		);
		expect(blocked.status).toBe(429);
		expect(blocked.headers.get('Retry-After')).toBe('60');
		expect(blocked.headers.get('Content-Type')).toBe('text/plain');
	});

	it('blocks rotating leftmost X-Forwarded-For spoofing on the 6th request', async () => {
		for (let i = 1; i <= 5; i++) {
			const spoofed = `198.51.100.${100 + i}`;
			const res = await middleware(
				makeContext({
					clientAddress: spoofed,
					headers: { 'x-forwarded-for': `${spoofed}, 127.0.0.1` }
				}),
				okNext
			);
			expect(res.status).toBe(200);
		}

		const sixth = await middleware(
			makeContext({
				clientAddress: '198.51.100.106',
				headers: { 'x-forwarded-for': '198.51.100.106, 127.0.0.1' }
			}),
			okNext
		);
		expect(sixth.status).toBe(429);
		expect(sixth.headers.get('Retry-After')).toBe('60');
	});

	it('prevents victim IP lockout via spoofed leftmost X-Forwarded-For', async () => {
		for (let i = 0; i < 5; i++) {
			const res = await middleware(
				makeContext({
					clientAddress: '203.0.113.50',
					headers: { 'x-forwarded-for': '203.0.113.50, 127.0.0.1' }
				}),
				okNext
			);
			expect(res.status).toBe(200);
		}

		// Legitimate request from victim IP 203.0.113.50 must not be locked out
		const victimRes = await middleware(
			makeContext({
				clientAddress: '203.0.113.50',
				headers: { 'x-forwarded-for': '203.0.113.50' }
			}),
			okNext
		);
		expect(victimRes.status).toBe(200);
	});

	it('respects TRUSTED_PROXY_HEADER when configured', async () => {
		process.env.TRUSTED_PROXY_HEADER = 'x-real-ip';

		for (let i = 1; i <= 5; i++) {
			const res = await middleware(
				makeContext({
					pathname: '/api/membership',
					clientAddress: `198.51.100.${i}`,
					headers: {
						'x-real-ip': '203.0.113.99',
						'x-forwarded-for': `198.51.100.${i}`
					}
				}),
				okNext
			);
			expect(res.status).toBe(200);
		}

		const blocked = await middleware(
			makeContext({
				pathname: '/_actions/contact',
				clientAddress: '198.51.100.99',
				headers: {
					'x-real-ip': '203.0.113.99',
					'x-forwarded-for': '198.51.100.99'
				}
			}),
			okNext
		);
		expect(blocked.status).toBe(429);
	});

	it('keeps rateLimitStore.size within its configured cap under unique-IP floods', async () => {
		const cap = rateLimitStore.maxEntries;
		const total = cap + 500;

		for (let i = 0; i < total; i++) {
			const a = Math.floor(i / 65536) % 256;
			const b = Math.floor(i / 256) % 256;
			const c = i % 256;
			const ip = `10.${a}.${b}.${c}`;
			const res = await middleware(
				makeContext({
					clientAddress: ip,
					headers: { 'x-forwarded-for': ip }
				}),
				okNext
			);
			expect(res.status).toBe(200);
		}

		expect(rateLimitStore.size).toBe(cap);
	});

	it('keeps same-origin POST enforcement intact', async () => {
		const res = await middleware(
			makeContext({
				headers: { origin: 'https://evil.example' }
			}),
			okNext
		);
		expect(res.status).toBe(403);
	});
});
