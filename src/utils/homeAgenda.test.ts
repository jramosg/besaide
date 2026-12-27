import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ProcessedEvent } from '@/types/Events';
import {
	doesEventOverlapRange,
	formatLocalDate,
	getMonthRange,
	getVisibleCalendarRange,
	MAX_HOME_AGENDA_CARDS,
	parseHomeAgendaParams,
	selectMonthAgendaData
} from '@/utils/homeAgenda';

const mockCollectionEntries = [
	{
		id: '2025-old-outing',
		collection: 'events' as const,
		data: {
			title: '2025 Old Outing',
			date: new Date(2025, 4, 10),
			type: 'mountain'
		}
	},
	{
		id: '2026-cross-month',
		collection: 'events' as const,
		data: {
			title: 'Cross Month Outing',
			date: new Date(2026, 4, 30),
			endDate: new Date(2026, 5, 2),
			type: 'mountain'
		}
	},
	{
		id: '2026-june-event',
		collection: 'events' as const,
		data: {
			title: 'June Outing',
			date: new Date(2026, 5, 14),
			type: 'mountain'
		}
	},
	{
		id: '2026-july-outside-day',
		collection: 'events' as const,
		data: {
			title: 'July Outside Grid Day',
			date: new Date(2026, 6, 3),
			type: 'course'
		}
	},
	{
		id: '2026-december-far',
		collection: 'events' as const,
		data: {
			title: 'December Far Outing',
			date: new Date(2026, 11, 20),
			type: 'event'
		}
	}
];

vi.mock('astro:content', () => ({
	getCollection: vi.fn(async () => mockCollectionEntries)
}));

function makeEvent(
	id: string,
	date: Date,
	endDate?: Date,
	agendaSection = '/agenda'
): ProcessedEvent {
	return {
		id,
		collection: 'events',
		slug: `${agendaSection}/${date.getFullYear()}/${id}`,
		isPast: false,
		data: {
			title: id,
			date,
			endDate,
			type: 'mountain'
		}
	} as unknown as ProcessedEvent;
}

describe('getVisibleCalendarRange', () => {
	it('returns an exact 42-day Monday-first window including outside days', () => {
		// December 2026 starts on Tuesday -> grid starts Monday Nov 30, 2026
		// and ends Sunday Jan 10, 2027 (42 days)
		const range = getVisibleCalendarRange(2026, 11);
		expect(formatLocalDate(range.start)).toBe('2026-11-30');
		expect(formatLocalDate(range.end)).toBe('2027-01-10');
		expect(range.start.getDay()).toBe(1); // Monday
		expect(range.end.getDay()).toBe(0); // Sunday
	});

	it('starts on the 1st when the month begins on a Monday', () => {
		// June 2026 starts on Monday June 1 -> ends Sunday July 12 (42 days)
		const range = getVisibleCalendarRange(2026, 5);
		expect(formatLocalDate(range.start)).toBe('2026-06-01');
		expect(formatLocalDate(range.end)).toBe('2026-07-12');
	});
});

describe('doesEventOverlapRange', () => {
	const june2026 = getMonthRange(2026, 5);

	it('matches single-day events inside the range and rejects outside ones', () => {
		expect(doesEventOverlapRange(new Date(2026, 5, 1), null, june2026)).toBe(
			true
		);
		expect(doesEventOverlapRange(new Date(2026, 5, 30), null, june2026)).toBe(
			true
		);
		expect(doesEventOverlapRange(new Date(2026, 4, 31), null, june2026)).toBe(
			false
		);
		expect(doesEventOverlapRange(new Date(2026, 6, 1), null, june2026)).toBe(
			false
		);
	});

	it('matches multi-day events that cross month boundaries', () => {
		// Starts in May, ends in June
		expect(
			doesEventOverlapRange(
				new Date(2026, 4, 30),
				new Date(2026, 5, 2),
				june2026
			)
		).toBe(true);
		// Starts in June, ends in July
		expect(
			doesEventOverlapRange(
				new Date(2026, 5, 29),
				new Date(2026, 6, 3),
				june2026
			)
		).toBe(true);
		// Spans entire month
		expect(
			doesEventOverlapRange(
				new Date(2026, 4, 25),
				new Date(2026, 6, 5),
				june2026
			)
		).toBe(true);
	});
});

describe('selectMonthAgendaData', () => {
	it('returns only active-month cards (capped at 6) and visible-grid calendar markers without leaking other months', () => {
		const archive: ProcessedEvent[] = [
			makeEvent('old-2025', new Date(2025, 2, 15)),
			makeEvent('cross-may-june', new Date(2026, 4, 30), new Date(2026, 5, 1)),
			makeEvent('june-1', new Date(2026, 5, 3)),
			makeEvent('june-2', new Date(2026, 5, 7)),
			makeEvent('june-3', new Date(2026, 5, 10)),
			makeEvent('june-4', new Date(2026, 5, 14)),
			makeEvent('june-5', new Date(2026, 5, 21)),
			makeEvent('june-6', new Date(2026, 5, 28)),
			makeEvent('july-outside-visible', new Date(2026, 6, 5)),
			makeEvent('dec-2026-hidden', new Date(2026, 11, 20))
		];

		const result = selectMonthAgendaData(archive, 2026, 5);

		expect(result.monthKey).toBe('2026-5');
		expect(result.monthEvents).toHaveLength(MAX_HOME_AGENDA_CARDS);
		expect(result.monthEvents.map(e => e.id)).toEqual([
			'cross-may-june',
			'june-1',
			'june-2',
			'june-3',
			'june-4',
			'june-5'
		]);

		// Calendar markers include outside visible July 5 day and cross-month event,
		// but exclude 2025 and December 2026 archive entries.
		const markerSlugs = result.calendarEvents.map(e => e.slug);
		expect(markerSlugs).toContain('/agenda/2026/cross-may-june');
		expect(markerSlugs).toContain('/agenda/2026/july-outside-visible');
		expect(markerSlugs).not.toContain('/agenda/2025/old-2025');
		expect(markerSlugs).not.toContain('/agenda/2026/dec-2026-hidden');
	});
});

describe('parseHomeAgendaParams', () => {
	it('parses valid eu and es parameters', () => {
		expect(
			parseHomeAgendaParams(new URLSearchParams('year=2026&month=6&lang=eu'))
		).toEqual({
			ok: true,
			year: 2026,
			monthIndex: 5,
			lang: 'eu'
		});

		expect(
			parseHomeAgendaParams(new URLSearchParams('year=2025&month=12&lang=es'))
		).toEqual({
			ok: true,
			year: 2025,
			monthIndex: 11,
			lang: 'es'
		});
	});

	it('rejects invalid year, month, or lang inputs', () => {
		for (const query of [
			'',
			'year=abc&month=6&lang=eu',
			'year=1899&month=6&lang=eu',
			'year=2101&month=6&lang=eu',
			'year=2026&month=0&lang=eu',
			'year=2026&month=13&lang=eu',
			'year=2026&month=6.5&lang=eu',
			'year=2026&month=6&lang=en',
			'year=2026&month=6'
		]) {
			expect(parseHomeAgendaParams(new URLSearchParams(query)).ok).toBe(false);
		}
	});
});

describe('sortedAndFilteredEvents with dateRange', () => {
	it('filters to only events overlapping the visible month range', async () => {
		const { sortedAndFilteredEvents } = await import('@/utils/events');
		const juneVisible = getVisibleCalendarRange(2026, 5);

		const filtered = await sortedAndFilteredEvents(
			'/agenda',
			new Date(2026, 5, 10),
			{ dateRange: juneVisible }
		);

		expect(filtered.map(e => e.id)).toEqual([
			'2026-cross-month',
			'2026-june-event',
			'2026-july-outside-day'
		]);
		expect(filtered.map(e => e.id)).not.toContain('2025-old-outing');
		expect(filtered.map(e => e.id)).not.toContain('2026-december-far');
	});

	it('preserves full-archive behavior when dateRange is omitted', async () => {
		const { sortedAndFilteredEvents } = await import('@/utils/events');
		const all = await sortedAndFilteredEvents('/agenda', new Date(2026, 5, 10));
		expect(all).toHaveLength(mockCollectionEntries.length);
	});
});

describe('HomeAgenda SSR regression guard', () => {
	it('does not render hidden non-active month groups or full-archive payloads in HomeAgenda.astro', () => {
		const homeAgendaPath = path.resolve(
			import.meta.dirname,
			'../components/HomeAgenda.astro'
		);
		const source = readFileSync(homeAgendaPath, 'utf8');

		expect(source).toContain('dateRange');
		expect(source).toContain('getVisibleCalendarRange');
		expect(source).toContain('selectMonthAgendaData');
		expect(source).not.toContain('eventsByMonth');
		expect(source).not.toContain('monthKeys');
	});
});
