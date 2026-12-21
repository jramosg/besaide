import type { CollectionEntry } from 'astro:content';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getCollectionMock } = vi.hoisted(() => ({
	getCollectionMock: vi.fn()
}));

vi.mock('astro:content', () => ({
	getCollection: getCollectionMock
}));

import { sortedNewsPosts } from '@/utils/news';

const makeNewsEntry = (id: string, date: Date): CollectionEntry<'news'> =>
	({
		id,
		collection: 'news',
		data: {
			titleEu: id,
			date,
			summaryEu: 'Laburpena',
			summaryEs: 'Resumen'
		}
	}) as CollectionEntry<'news'>;

describe('sortedNewsPosts', () => {
	beforeEach(() => {
		getCollectionMock.mockReset();
	});

	it('sorts news posts newest first without mutating entry.data.date', async () => {
		const oldest = new Date(2025, 0, 10, 8, 30, 0, 0);
		const newest = new Date(2026, 8, 25, 19, 15, 45, 0);
		const middle = new Date(2026, 2, 12, 12, 0, 0, 0);
		const originalTimestamps = [
			oldest.getTime(),
			newest.getTime(),
			middle.getTime()
		];

		const entries = [
			makeNewsEntry('oldest-post', oldest),
			makeNewsEntry('newest-post', newest),
			makeNewsEntry('middle-post', middle)
		];
		getCollectionMock.mockResolvedValue(entries);

		const result = await sortedNewsPosts();

		expect(result.map(item => item.id)).toEqual([
			'newest-post',
			'middle-post',
			'oldest-post'
		]);
		expect([oldest.getTime(), newest.getTime(), middle.getTime()]).toEqual(
			originalTimestamps
		);
	});
});
