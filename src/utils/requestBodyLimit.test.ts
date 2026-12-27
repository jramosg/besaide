import { describe, expect, it } from 'vitest';

import {
	isRequestBodyTooLarge,
	MAX_FORM_BODY_BYTES,
	readJsonWithLimit
} from '@/utils/requestBodyLimit';

const createChunkedRequest = (chunks: string[], headers?: HeadersInit) => {
	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) {
				controller.enqueue(encoder.encode(chunk));
			}
			controller.close();
		}
	});

	return new Request('https://besaide.eus/api/contact', {
		method: 'POST',
		headers,
		body: stream,
		duplex: 'half'
	} as RequestInit);
};

describe('requestBodyLimit', () => {
	it('accepts JSON bodies up to the 16 KiB limit', async () => {
		const paddingLength = MAX_FORM_BODY_BYTES - '{"x":""}'.length;
		const body = JSON.stringify({ x: 'a'.repeat(paddingLength) });
		expect(Buffer.byteLength(body)).toBe(MAX_FORM_BODY_BYTES);

		const request = new Request('https://besaide.eus/api/contact', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'Content-Length': String(Buffer.byteLength(body))
			},
			body
		});

		expect(await isRequestBodyTooLarge(request)).toBe(false);
		const result = await readJsonWithLimit(request);
		expect(result.ok).toBe(true);
	});

	it('rejects requests whose Content-Length exceeds 16 KiB', async () => {
		const request = new Request('https://besaide.eus/api/contact', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'Content-Length': String(MAX_FORM_BODY_BYTES + 1)
			},
			body: '{}'
		});

		expect(await isRequestBodyTooLarge(request)).toBe(true);
		expect(await readJsonWithLimit(request)).toEqual({
			ok: false,
			status: 413
		});
	});

	it('rejects streamed bodies exceeding 16 KiB without Content-Length', async () => {
		const chunk = 'a'.repeat(4096);
		const reqForCheck = createChunkedRequest([chunk, chunk, chunk, chunk, 'b']);
		expect(await isRequestBodyTooLarge(reqForCheck)).toBe(true);

		const reqForRead = createChunkedRequest([chunk, chunk, chunk, chunk, 'b']);
		expect(await readJsonWithLimit(reqForRead)).toEqual({
			ok: false,
			status: 413
		});
	});

	it('cancels open async streams cleanly when body exceeds 16 KiB', async () => {
		const encoder = new TextEncoder();
		let pulled = 0;
		let cancelled = false;
		const stream = new ReadableStream<Uint8Array>({
			pull(controller) {
				pulled += 1;
				controller.enqueue(encoder.encode('a'.repeat(8192)));
			},
			cancel() {
				cancelled = true;
			}
		});

		const request = new Request('https://besaide.eus/api/contact', {
			method: 'POST',
			body: stream,
			duplex: 'half'
		} as RequestInit);

		expect(await isRequestBodyTooLarge(request)).toBe(true);
		expect(cancelled).toBe(true);
		expect(pulled).toBeLessThan(10);
	});

	it('rejects streamed bodies exceeding 16 KiB even with a spoofed small Content-Length', async () => {
		const chunk = 'a'.repeat(5000);
		const request = createChunkedRequest([chunk, chunk, chunk, chunk], {
			'Content-Type': 'application/json',
			'Content-Length': '10'
		});

		expect(await readJsonWithLimit(request)).toEqual({
			ok: false,
			status: 413
		});
	});

	it('returns 400 for malformed JSON within the size limit', async () => {
		const request = new Request('https://besaide.eus/api/contact', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: '{invalid-json'
		});

		expect(await readJsonWithLimit(request)).toEqual({
			ok: false,
			status: 400
		});
	});
});
