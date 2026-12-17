import type { APIContext } from 'astro';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetCollection } = vi.hoisted(() => ({
	mockGetCollection: vi.fn()
}));

vi.mock('astro:content', () => ({
	getCollection: mockGetCollection
}));

import { GET } from '@/pages/sitemap.xml';

interface Deferred<T> {
	promise: Promise<T>;
	resolve: (value: T) => void;
}

function createDeferred<T>(): Deferred<T> {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>(res => {
		resolve = res;
	});
	return { promise, resolve };
}

describe('sitemap.xml GET handler', () => {
	beforeEach(() => {
		mockGetCollection.mockReset();
	});

	it('fetches news and events collections concurrently and returns expected XML output', async () => {
		const newsDeferred = createDeferred<Array<{ id: string }>>();
		const eventsDeferred =
			createDeferred<Array<{ id: string; data: { date: Date } }>>();

		mockGetCollection.mockImplementation((collection: string) => {
			if (collection === 'news') {
				return newsDeferred.promise;
			}
			if (collection === 'events') {
				return eventsDeferred.promise;
			}
			throw new Error(`Unexpected collection: ${collection}`);
		});

		const context = {
			site: new URL('https://besaide.eus/')
		} as APIContext;

		const responsePromise = GET(context);

		// Both collection lookups must be started before either promise resolves
		expect(mockGetCollection).toHaveBeenCalledTimes(2);
		expect(mockGetCollection).toHaveBeenNthCalledWith(1, 'news');
		expect(mockGetCollection).toHaveBeenNthCalledWith(2, 'events');

		const currentYear = new Date().getFullYear();
		const pastYear = currentYear - 1;

		newsDeferred.resolve([{ id: 'albiste-bat' }, { id: 'bigarren-albistea' }]);
		eventsDeferred.resolve([
			{ id: 'uda-irteera', data: { date: new Date(`${currentYear}-06-15`) } },
			{ id: 'iazko-irteera', data: { date: new Date(`${pastYear}-10-05`) } }
		]);

		const response = await responsePromise;

		expect(response.status).toBe(200);
		expect(response.headers.get('Content-Type')).toBe('application/xml');
		expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');

		const xml = await response.text();
		expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
		expect(xml).toContain('<loc>https://besaide.eus/</loc>');
		expect(xml).toContain('<loc>https://besaide.eus/besaide</loc>');
		expect(xml).toContain(
			'<loc>https://besaide.eus/albisteak/albiste-bat</loc>'
		);
		expect(xml).toContain(
			'<loc>https://besaide.eus/albisteak/bigarren-albistea</loc>'
		);
		expect(xml).toContain(
			`<loc>https://besaide.eus/agenda/${currentYear}/uda-irteera</loc>`
		);
		expect(xml).toContain(
			`<loc>https://besaide.eus/agenda/${pastYear}/iazko-irteera</loc>`
		);
		expect(xml).toContain(
			`<loc>https://besaide.eus/agenda/${currentYear}</loc>`
		);
		expect(xml).toContain(`<loc>https://besaide.eus/agenda/${pastYear}</loc>`);

		// Verify URL section ordering: static pages -> news -> events -> agenda years
		const staticIdx = xml.indexOf('<loc>https://besaide.eus/besaide</loc>');
		const newsIdx = xml.indexOf(
			'<loc>https://besaide.eus/albisteak/albiste-bat</loc>'
		);
		const eventIdx = xml.indexOf(
			`<loc>https://besaide.eus/agenda/${currentYear}/uda-irteera</loc>`
		);
		const yearIdx = xml.indexOf(
			`<loc>https://besaide.eus/agenda/${currentYear}</loc>`
		);

		expect(staticIdx).toBeGreaterThan(-1);
		expect(newsIdx).toBeGreaterThan(staticIdx);
		expect(eventIdx).toBeGreaterThan(newsIdx);
		expect(yearIdx).toBeGreaterThan(eventIdx);
	});
});
