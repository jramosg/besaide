import type { CollectionEntry } from 'astro:content';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getCollectionMock } = vi.hoisted(() => ({
	getCollectionMock: vi.fn()
}));

vi.mock('astro:content', () => ({
	getCollection: getCollectionMock
}));

import { processEvent, sortedAndFilteredEvents } from '@/utils/events';

const makeEventEntry = (id: string, date: Date): CollectionEntry<'events'> =>
	({
		id,
		collection: 'events',
		data: {
			title: id,
			date,
			type: 'mountain'
		}
	}) as CollectionEntry<'events'>;

describe('events utils', () => {
	beforeEach(() => {
		getCollectionMock.mockReset();
	});

	it('sorts events chronologically (oldest first) and preserves entry.data.date without mutation', async () => {
		const dateLate = new Date(2026, 5, 20, 18, 45, 30, 500);
		const dateEarly = new Date(2026, 1, 10, 9, 15, 0, 250);
		const dateMid = new Date(2026, 3, 15, 14, 30, 10, 0);
		const originalTimestamps = [
			dateLate.getTime(),
			dateEarly.getTime(),
			dateMid.getTime()
		];

		const entries = [
			makeEventEntry('Evento Tarde', dateLate),
			makeEventEntry('Evento Temprano', dateEarly),
			makeEventEntry('Evento Medio', dateMid)
		];
		getCollectionMock.mockResolvedValue(entries);

		const today = new Date(2026, 3, 15, 16, 0, 0, 0);
		const todayTimestamp = today.getTime();
		const result = await sortedAndFilteredEvents('agenda', today);

		expect(result.map(item => item.id)).toEqual([
			'Evento Temprano',
			'Evento Medio',
			'Evento Tarde'
		]);
		expect(result.map(item => item.slug)).toEqual([
			'agenda/2026/evento-temprano',
			'agenda/2026/evento-medio',
			'agenda/2026/evento-tarde'
		]);
		expect(entries.map(item => item.data.date.getTime())).toEqual(
			originalTimestamps
		);
		expect(today.getTime()).toBe(todayTimestamp);
	});

	it('filters events by yearFilter', async () => {
		getCollectionMock.mockResolvedValue([
			makeEventEntry('event-2025', new Date(2025, 11, 31, 12, 0, 0)),
			makeEventEntry('event-2026-b', new Date(2026, 6, 10, 12, 0, 0)),
			makeEventEntry('event-2026-a', new Date(2026, 0, 5, 12, 0, 0)),
			makeEventEntry('event-2027', new Date(2027, 0, 1, 12, 0, 0))
		]);

		const result = await sortedAndFilteredEvents(
			'agenda-es',
			new Date(2026, 5, 1, 12, 0, 0),
			{ yearFilter: 2026 }
		);

		expect(result.map(item => item.id)).toEqual([
			'event-2026-a',
			'event-2026-b'
		]);
		expect(result[0].slug).toBe('agenda-es/2026/event-2026-a');
	});

	it('computes isPast against local midnight boundaries', async () => {
		const today = new Date(2026, 4, 10, 15, 30, 0, 0);
		const yesterdayLate = new Date(2026, 4, 9, 23, 59, 59, 999);
		const todayMidnight = new Date(2026, 4, 10, 0, 0, 0, 0);
		const todayEarlier = new Date(2026, 4, 10, 8, 0, 0, 0);
		const tomorrowEarly = new Date(2026, 4, 11, 0, 0, 1, 0);

		getCollectionMock.mockResolvedValue([
			makeEventEntry('yesterday-late', yesterdayLate),
			makeEventEntry('today-midnight', todayMidnight),
			makeEventEntry('today-earlier', todayEarlier),
			makeEventEntry('tomorrow-early', tomorrowEarly)
		]);

		const result = await sortedAndFilteredEvents('agenda', today);
		const isPastById = Object.fromEntries(
			result.map(item => [item.id, item.isPast])
		);

		expect(isPastById).toEqual({
			'yesterday-late': true,
			'today-midnight': false,
			'today-earlier': false,
			'tomorrow-early': false
		});
	});

	it('processes a single event with local-midnight isPast and without mutating entry.data.date', async () => {
		const eventDate = new Date(2026, 4, 10, 7, 45, 12, 345);
		const originalTime = eventDate.getTime();
		const entry = makeEventEntry('Single Event', eventDate);

		const sameDayResult = await processEvent(
			entry,
			'agenda',
			new Date(2026, 4, 10, 22, 0, 0)
		);
		expect(sameDayResult.isPast).toBe(false);
		expect(sameDayResult.slug).toBe('agenda/2026/single-event');
		expect(entry.data.date.getTime()).toBe(originalTime);

		const nextDayResult = await processEvent(
			entry,
			'agenda',
			new Date(2026, 4, 11, 0, 0, 0)
		);
		expect(nextDayResult.isPast).toBe(true);
		expect(entry.data.date.getTime()).toBe(originalTime);
	});
});
