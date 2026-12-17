import type { Langs } from '@/i18n/ui';
import type { ProcessedEvent } from '@/types/Events';

export interface DateRange {
	start: Date;
	end: Date;
}

export interface CalendarEvent {
	date: string; // YYYY-MM-DD (local date)
	endDate?: string; // YYYY-MM-DD (local date, for multi-day events)
	type: string;
	slug: string;
}

export interface MonthAgendaData {
	monthKey: string;
	monthEvents: ProcessedEvent[];
	calendarEvents: CalendarEvent[];
}

export type ParsedHomeAgendaParams =
	| {
			ok: true;
			year: number;
			monthIndex: number; // 0-indexed (0..11)
			lang: Langs;
	  }
	| {
			ok: false;
			error: string;
	  };

export const MAX_HOME_AGENDA_CARDS = 6;
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

/** Normalize a Date to local midnight (00:00:00.000). */
export function startOfLocalDay(d: Date): Date {
	return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Format a Date as YYYY-MM-DD using local date parts (avoiding UTC shift). */
export function formatLocalDate(d: Date): string {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

/** Inclusive start and end dates of a calendar month (monthIndex is 0..11). */
export function getMonthRange(year: number, monthIndex: number): DateRange {
	const start = new Date(year, monthIndex, 1);
	const end = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999);
	return { start, end };
}

/**
 * Exact 42-day visible range for react-day-picker with:
 * weekStartsOn={1}, showOutsideDays, fixedWeeks.
 */
export function getVisibleCalendarRange(
	year: number,
	monthIndex: number
): DateRange {
	const firstOfMonth = new Date(year, monthIndex, 1);
	const startDow = (firstOfMonth.getDay() + 6) % 7; // Monday = 0 .. Sunday = 6
	const start = new Date(year, monthIndex, 1 - startDow);
	const end = new Date(
		start.getFullYear(),
		start.getMonth(),
		start.getDate() + 41,
		23,
		59,
		59,
		999
	);
	return { start, end };
}

/**
 * Check whether an event's [date, endDate || date] span overlaps [range.start, range.end]
 * using local calendar-day boundaries.
 */
export function doesEventOverlapRange(
	eventDate: Date,
	eventEndDate: Date | null | undefined,
	range: DateRange
): boolean {
	const evStart = startOfLocalDay(new Date(eventDate)).getTime();
	const rawEnd = eventEndDate
		? startOfLocalDay(new Date(eventEndDate)).getTime()
		: evStart;
	const evEnd = rawEnd >= evStart ? rawEnd : evStart;

	const rangeStart = startOfLocalDay(range.start).getTime();
	const rangeEnd = startOfLocalDay(range.end).getTime();

	return evStart <= rangeEnd && evEnd >= rangeStart;
}

/** Serialize lightweight calendar marker data for HomeCalendar.tsx. */
export function toCalendarEvent(event: ProcessedEvent): CalendarEvent {
	return {
		date: formatLocalDate(new Date(event.data.date)),
		endDate: event.data.endDate
			? formatLocalDate(new Date(event.data.endDate))
			: undefined,
		type: event.data.type,
		slug: event.slug
	};
}

/**
 * Build the active month's card list (max 6) and visible-grid calendar markers
 * from a list of processed events.
 */
export function selectMonthAgendaData(
	events: ProcessedEvent[],
	year: number,
	monthIndex: number
): MonthAgendaData {
	const monthRange = getMonthRange(year, monthIndex);
	const visibleRange = getVisibleCalendarRange(year, monthIndex);

	const visibleEvents = events.filter(event =>
		doesEventOverlapRange(event.data.date, event.data.endDate, visibleRange)
	);

	const monthEvents = visibleEvents
		.filter(event =>
			doesEventOverlapRange(event.data.date, event.data.endDate, monthRange)
		)
		.slice(0, MAX_HOME_AGENDA_CARDS);

	return {
		monthKey: `${year}-${monthIndex}`,
		monthEvents,
		calendarEvents: visibleEvents.map(toCalendarEvent)
	};
}

/** Validate query parameters for the /api/home-agenda partial endpoint. */
export function parseHomeAgendaParams(
	searchParams: URLSearchParams
): ParsedHomeAgendaParams {
	const rawYear = searchParams.get('year');
	const rawMonth = searchParams.get('month');
	const rawLang = searchParams.get('lang');

	if (!rawYear || !/^\d{4}$/.test(rawYear)) {
		return { ok: false, error: 'Invalid year parameter' };
	}
	const year = Number(rawYear);
	if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) {
		return { ok: false, error: 'Year out of range' };
	}

	if (!rawMonth || !/^\d{1,2}$/.test(rawMonth)) {
		return { ok: false, error: 'Invalid month parameter' };
	}
	const month = Number(rawMonth);
	if (!Number.isInteger(month) || month < 1 || month > 12) {
		return { ok: false, error: 'Month out of range' };
	}

	if (rawLang !== 'eu' && rawLang !== 'es') {
		return { ok: false, error: 'Invalid lang parameter' };
	}

	return {
		ok: true,
		year,
		monthIndex: month - 1,
		lang: rawLang
	};
}
