import { describe, expect, it, vi } from 'vitest';

vi.mock('astro:middleware', () => ({
	defineMiddleware: (fn: unknown) => fn
}));

import {
	getHeaderOrigin,
	isAllowedRequestOrigin,
	onRequest
} from '@/middleware';

const createPostRequest = (headers: HeadersInit = {}) =>
	new Request('https://besaide.eus/api/contact', {
		method: 'POST',
		headers
	});

describe('getHeaderOrigin', () => {
	it('returns normalized origin for valid http and https URLs', () => {
		expect(getHeaderOrigin('https://besaide.eus')).toBe('https://besaide.eus');
		expect(getHeaderOrigin('https://besaide.eus:443/kontaktua')).toBe(
			'https://besaide.eus'
		);
		expect(getHeaderOrigin('http://besaide.eus:8080/kontaktua')).toBe(
			'http://besaide.eus:8080'
		);
		expect(getHeaderOrigin('http://[::1]:1234')).toBe('http://[::1]:1234');
	});

	it('returns null for null, empty, malformed, or non-http(s) values', () => {
		expect(getHeaderOrigin(null)).toBeNull();
		expect(getHeaderOrigin('')).toBeNull();
		expect(getHeaderOrigin('null')).toBeNull();
		expect(getHeaderOrigin('not-a-url')).toBeNull();
		expect(getHeaderOrigin('file:///etc/passwd')).toBeNull();
		expect(getHeaderOrigin('blob:https://besaide.eus/1234')).toBeNull();
		expect(getHeaderOrigin('javascript:alert(1)')).toBeNull();
	});
});

describe('isAllowedRequestOrigin', () => {
	it('allows trusted HTTPS production origins', () => {
		expect(
			isAllowedRequestOrigin(
				createPostRequest({ origin: 'https://besaide.eus' }),
				'https://besaide.eus',
				false
			)
		).toBe(true);

		expect(
			isAllowedRequestOrigin(
				createPostRequest({ origin: 'https://www.besaide.eus' }),
				'https://besaide.eus',
				false
			)
		).toBe(true);

		expect(
			isAllowedRequestOrigin(
				createPostRequest({ origin: 'https://besaide.eus:443' }),
				'https://besaide.eus',
				false
			)
		).toBe(true);
	});

	it('rejects untrusted Origin even when Referer is allowed', () => {
		expect(
			isAllowedRequestOrigin(
				createPostRequest({
					origin: 'https://untrusted.example',
					referer: 'https://besaide.eus/kontaktua'
				}),
				'https://besaide.eus',
				false
			)
		).toBe(false);
	});

	it('rejects Origin: null and empty Origin without falling back to Referer', () => {
		expect(
			isAllowedRequestOrigin(
				createPostRequest({
					origin: 'null',
					referer: 'https://besaide.eus/kontaktua'
				}),
				'https://besaide.eus',
				false
			)
		).toBe(false);

		expect(
			isAllowedRequestOrigin(
				createPostRequest({
					origin: '',
					referer: 'https://besaide.eus/kontaktua'
				}),
				'https://besaide.eus',
				false
			)
		).toBe(false);
	});

	it('rejects insecure http:// and non-default port origins for production domains', () => {
		expect(
			isAllowedRequestOrigin(
				createPostRequest({ origin: 'http://besaide.eus' }),
				'https://besaide.eus',
				false
			)
		).toBe(false);

		expect(
			isAllowedRequestOrigin(
				createPostRequest({ origin: 'http://besaide.eus:8080' }),
				'https://besaide.eus',
				false
			)
		).toBe(false);

		expect(
			isAllowedRequestOrigin(
				createPostRequest({ origin: 'https://besaide.eus:8443' }),
				'https://besaide.eus',
				false
			)
		).toBe(false);
	});

	it('falls back to Referer only when Origin is absent', () => {
		expect(
			isAllowedRequestOrigin(
				createPostRequest({ referer: 'https://besaide.eus/kontaktua' }),
				'https://besaide.eus',
				false
			)
		).toBe(true);

		expect(
			isAllowedRequestOrigin(
				createPostRequest({ referer: 'https://www.besaide.eus/bazkidetza' }),
				'https://besaide.eus',
				false
			)
		).toBe(true);

		expect(
			isAllowedRequestOrigin(
				createPostRequest({ referer: 'https://untrusted.example/kontaktua' }),
				'https://besaide.eus',
				false
			)
		).toBe(false);

		expect(
			isAllowedRequestOrigin(
				createPostRequest({ referer: 'http://besaide.eus:8080/kontaktua' }),
				'https://besaide.eus',
				false
			)
		).toBe(false);

		expect(
			isAllowedRequestOrigin(createPostRequest(), 'https://besaide.eus', false)
		).toBe(false);
	});

	it('rejects loopback origins in production and allows them in development', () => {
		const loopbackOrigins = [
			'http://localhost:1234',
			'http://localhost:9999',
			'http://127.0.0.1:1234',
			'http://[::1]:1234'
		];

		for (const origin of loopbackOrigins) {
			expect(
				isAllowedRequestOrigin(
					createPostRequest({ origin }),
					'https://besaide.eus',
					false
				)
			).toBe(false);

			expect(
				isAllowedRequestOrigin(createPostRequest({ origin }), origin, false)
			).toBe(false);

			expect(
				isAllowedRequestOrigin(createPostRequest({ origin }), origin, true)
			).toBe(true);
		}

		expect(
			isAllowedRequestOrigin(
				createPostRequest({ origin: 'https://untrusted.example' }),
				'http://localhost:1234',
				true
			)
		).toBe(false);
	});

	it('does not trust an untrusted requestOrigin', () => {
		expect(
			isAllowedRequestOrigin(
				createPostRequest({ origin: 'http://evil.example' }),
				'http://evil.example',
				false
			)
		).toBe(false);
	});
});

describe('onRequest middleware', () => {
	it('returns 403 for protected POST requests with untrusted Origin and allowed Referer', async () => {
		const next = vi.fn(() => Promise.resolve(new Response('ok')));
		const context = {
			url: new URL('https://besaide.eus/api/contact'),
			request: createPostRequest({
				origin: 'https://untrusted.example',
				referer: 'https://besaide.eus/kontaktua'
			}),
			clientAddress: '198.51.100.1'
		};

		const response = await onRequest(context as never, next);

		expect(response?.status).toBe(403);
		expect(next).not.toHaveBeenCalled();
	});

	it('calls next() for protected POST requests with a trusted HTTPS Origin', async () => {
		const next = vi.fn(() => Promise.resolve(new Response('ok')));
		const context = {
			url: new URL('https://besaide.eus/api/contact'),
			request: createPostRequest({
				origin: 'https://besaide.eus'
			}),
			clientAddress: '198.51.100.2'
		};

		const response = await onRequest(context as never, next);

		expect(response?.status).toBe(200);
		expect(next).toHaveBeenCalledTimes(1);
	});
});
