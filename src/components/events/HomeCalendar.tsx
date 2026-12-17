import { useEffect, useMemo, useRef, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import { navigate } from 'astro:transitions/client';
import 'react-day-picker/style.css';
import type { CalendarEvent } from '@/utils/homeAgenda';

// Monday-first weekday abbreviations
const WEEKDAYS_EU = ['al.', 'ar.', 'az.', 'og.', 'or.', 'lr.', 'ig.'];
const WEEKDAYS_ES = ['lu.', 'ma.', 'mi.', 'ju.', 'vi.', 'sá.', 'do.'];

// Full names for screen readers, Monday first
const WEEKDAY_NAMES_EU = [
	'astelehena',
	'asteartea',
	'asteazkena',
	'osteguna',
	'ostirala',
	'larunbata',
	'igandea'
];
const WEEKDAY_NAMES_ES = [
	'lunes',
	'martes',
	'miércoles',
	'jueves',
	'viernes',
	'sábado',
	'domingo'
];

const MONTHS_EU = [
	'urtarrila',
	'otsaila',
	'martxoa',
	'apirila',
	'maiatza',
	'ekaina',
	'uztaila',
	'abuztua',
	'iraila',
	'urria',
	'azaroa',
	'abendua'
];
const MONTHS_ES = [
	'enero',
	'febrero',
	'marzo',
	'abril',
	'mayo',
	'junio',
	'julio',
	'agosto',
	'septiembre',
	'octubre',
	'noviembre',
	'diciembre'
];

/** Basque year suffix: "eko" when year ends in 5 or is a multiple of 10, "ko" otherwise */
function basqueYearSuffix(year: number): string {
	const lastDigit = year % 10;
	return lastDigit === 5 || lastDigit === 0 ? 'eko' : 'ko';
}

function formatCaption(date: Date, lang: 'eu' | 'es'): string {
	const year = date.getFullYear();
	const monthIdx = date.getMonth();
	if (lang === 'eu') {
		return `${year}${basqueYearSuffix(year)} ${MONTHS_EU[monthIdx]}`;
	}
	const month = MONTHS_ES[monthIdx];
	return `${month.charAt(0).toUpperCase()}${month.slice(1)} ${year}`;
}

/**
 * Spoken label of a day. It starts with the number the button shows,
 * so voice-control users can say what they see.
 */
function formatDayLabel(date: Date, lang: 'eu' | 'es'): string {
	const day = date.getDate();
	const year = date.getFullYear();
	const dow = (date.getDay() + 6) % 7;
	if (lang === 'eu') {
		const month = MONTHS_EU[date.getMonth()];
		return `${day}, ${WEEKDAY_NAMES_EU[dow]}, ${year}${basqueYearSuffix(year)} ${month}`;
	}
	const month = MONTHS_ES[date.getMonth()];
	return `${day} de ${month} de ${year}, ${WEEKDAY_NAMES_ES[dow]}`;
}

interface HomeCalendarProps {
	events: CalendarEvent[];
	lang: 'eu' | 'es';
	initialYear?: number;
	initialMonth?: number;
	endpoint?: string;
}

interface CachedMonth {
	html: string;
	hasEvents: boolean;
	events: CalendarEvent[];
}

/** Parse "YYYY-MM-DD" into a local Date */
function parseLocalDate(str: string): Date {
	const [y, m, d] = str.split('-').map(Number);
	return new Date(y, m - 1, d);
}

/** Get all dates between start and end (inclusive) as Date objects */
function getDateRange(startStr: string, endStr: string): Date[] {
	const dates: Date[] = [];
	const start = parseLocalDate(startStr);
	const end = parseLocalDate(endStr);
	const current = new Date(start);
	while (current <= end) {
		dates.push(new Date(current));
		current.setDate(current.getDate() + 1);
	}
	return dates;
}

function eventKey(evt: CalendarEvent): string {
	return `${evt.slug}|${evt.date}|${evt.endDate ?? ''}`;
}

function mergeCalendarEvents(
	existing: CalendarEvent[],
	incoming: CalendarEvent[]
): CalendarEvent[] {
	if (incoming.length === 0) return existing;
	const byKey = new Map<string, CalendarEvent>();
	for (const evt of existing) {
		byKey.set(eventKey(evt), evt);
	}
	let changed = false;
	for (const evt of incoming) {
		const key = eventKey(evt);
		if (!byKey.has(key)) {
			byKey.set(key, evt);
			changed = true;
		}
	}
	return changed ? Array.from(byKey.values()) : existing;
}

function renderAgendaEvents(html: string, hasEvents: boolean): void {
	const container = document.getElementById('home-agenda-events');
	const emptyState = document.getElementById('home-agenda-empty');
	if (!container) return;

	container
		.querySelectorAll('.home-agenda-month-group')
		.forEach(node => node.remove());

	if (hasEvents && html) {
		const template = document.createElement('template');
		template.innerHTML = html.trim();
		const groupEl = template.content.firstElementChild;
		if (groupEl) {
			if (emptyState && emptyState.parentElement === container) {
				container.insertBefore(groupEl, emptyState);
			} else {
				container.prepend(groupEl);
			}
		}
	}

	if (emptyState) {
		emptyState.style.display = hasEvents ? 'none' : '';
	}
}

export default function HomeCalendar({
	events,
	lang,
	initialYear,
	initialMonth,
	endpoint = '/api/home-agenda'
}: HomeCalendarProps) {
	const initialDate = useMemo(() => {
		if (initialYear !== undefined && initialMonth !== undefined) {
			return new Date(initialYear, initialMonth, 1);
		}
		const now = new Date();
		return new Date(now.getFullYear(), now.getMonth(), 1);
	}, [initialYear, initialMonth]);

	const initialMonthKey = `${initialDate.getFullYear()}-${initialDate.getMonth()}`;
	const [month, setMonth] = useState(initialDate);
	const [knownEvents, setKnownEvents] = useState<CalendarEvent[]>(events);

	const cacheRef = useRef<Map<string, CachedMonth>>(new Map());
	const abortControllerRef = useRef<AbortController | null>(null);
	const activeMonthKeyRef = useRef<string>(initialMonthKey);
	const initialCachedRef = useRef<boolean>(false);

	useEffect(() => {
		return () => {
			abortControllerRef.current?.abort();
		};
	}, []);

	const weekdays = lang === 'eu' ? WEEKDAYS_EU : WEEKDAYS_ES;
	const weekdayNames = lang === 'eu' ? WEEKDAY_NAMES_EU : WEEKDAY_NAMES_ES;

	// Build modifier day sets for range highlighting + day→URL map
	const { rangeStart, rangeMiddle, rangeEnd, singleEvent, urlByDay } =
		useMemo(() => {
			const starts: Date[] = [];
			const middles: Date[] = [];
			const ends: Date[] = [];
			const singles: Date[] = [];
			// day key → { single?: slug, range?: slug } — single events take priority
			const dayLinks = new Map<string, { single?: string; range?: string }>();

			const toKey = (d: Date) =>
				`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

			for (const evt of knownEvents) {
				if (evt.endDate && evt.endDate !== evt.date) {
					const allDates = getDateRange(evt.date, evt.endDate);
					if (allDates.length >= 2) {
						starts.push(allDates[0]);
						ends.push(allDates[allDates.length - 1]);
						for (let i = 1; i < allDates.length - 1; i++) {
							middles.push(allDates[i]);
						}
					}
					for (const d of allDates) {
						const k = toKey(d);
						const entry = dayLinks.get(k) || {};
						if (!entry.range) entry.range = evt.slug;
						dayLinks.set(k, entry);
					}
				} else {
					singles.push(parseLocalDate(evt.date));
					const k = evt.date;
					const entry = dayLinks.get(k) || {};
					entry.single = evt.slug;
					dayLinks.set(k, entry);
				}
			}

			// Resolve: single wins over range
			const resolved = new Map<string, string>();
			for (const [k, v] of dayLinks) {
				resolved.set(k, v.single || v.range!);
			}

			return {
				rangeStart: starts,
				rangeMiddle: middles,
				rangeEnd: ends,
				singleEvent: singles,
				urlByDay: resolved
			};
		}, [knownEvents]);

	const handleDayClick = (day: Date) => {
		const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
		const url = urlByDay.get(key);
		if (url) navigate(url);
	};

	const ensureInitialMonthCached = () => {
		if (initialCachedRef.current) return;
		initialCachedRef.current = true;

		const initialCacheKey = `${lang}:${initialMonthKey}`;
		if (cacheRef.current.has(initialCacheKey)) return;

		const container = document.getElementById('home-agenda-events');
		const existingGroup = container?.querySelector<HTMLElement>(
			`.home-agenda-month-group[data-month-key="${initialMonthKey}"]`
		);
		cacheRef.current.set(initialCacheKey, {
			html: existingGroup?.outerHTML ?? '',
			hasEvents: Boolean(existingGroup),
			events
		});
	};

	const handleMonthChange = async (newMonth: Date) => {
		const prvMonth = month;
		setMonth(newMonth);
		if (
			prvMonth.getMonth() === newMonth.getMonth() &&
			prvMonth.getFullYear() === newMonth.getFullYear()
		) {
			return;
		}

		ensureInitialMonthCached();

		const targetYear = newMonth.getFullYear();
		const targetMonthIndex = newMonth.getMonth();
		const monthKey = `${targetYear}-${targetMonthIndex}`;
		const cacheKey = `${lang}:${monthKey}`;

		activeMonthKeyRef.current = monthKey;
		abortControllerRef.current?.abort();
		abortControllerRef.current = null;

		const cached = cacheRef.current.get(cacheKey);
		if (cached) {
			renderAgendaEvents(cached.html, cached.hasEvents);
			return;
		}

		const controller = new AbortController();
		abortControllerRef.current = controller;

		try {
			const params = new URLSearchParams({
				year: String(targetYear),
				month: String(targetMonthIndex + 1),
				lang
			});
			const response = await fetch(`${endpoint}?${params.toString()}`, {
				signal: controller.signal
			});
			if (!response.ok) {
				return;
			}

			const responseText = await response.text();
			if (controller.signal.aborted) return;

			const doc = new DOMParser().parseFromString(responseText, 'text/html');
			const payloadEl = doc.querySelector<HTMLElement>(
				'[data-home-agenda-payload]'
			);
			const hasEvents = payloadEl?.dataset.hasEvents === 'true';
			const groupEl = payloadEl?.querySelector('.home-agenda-month-group');
			const html = groupEl?.outerHTML ?? '';

			let fetchedEvents: CalendarEvent[] = [];
			if (payloadEl?.dataset.calendarEvents) {
				try {
					const parsed = JSON.parse(payloadEl.dataset.calendarEvents);
					if (Array.isArray(parsed)) {
						fetchedEvents = parsed;
					}
				} catch {
					fetchedEvents = [];
				}
			}

			const entry: CachedMonth = {
				html,
				hasEvents,
				events: fetchedEvents
			};
			cacheRef.current.set(cacheKey, entry);
			setKnownEvents(prev => mergeCalendarEvents(prev, fetchedEvents));

			if (
				!controller.signal.aborted &&
				activeMonthKeyRef.current === monthKey
			) {
				renderAgendaEvents(entry.html, entry.hasEvents);
			}
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') {
				return;
			}
		} finally {
			if (abortControllerRef.current === controller) {
				abortControllerRef.current = null;
			}
		}
	};

	return (
		<div className="home-cal-wrapper">
			<DayPicker
				key={lang}
				mode="single"
				month={month}
				onMonthChange={handleMonthChange}
				onDayClick={handleDayClick}
				weekStartsOn={1}
				showOutsideDays
				fixedWeeks
				formatters={{
					formatCaption: date => formatCaption(date, lang),
					formatWeekdayName: date => {
						const dow = (date.getDay() + 6) % 7;
						return weekdays[dow];
					}
				}}
				labels={{
					labelDayButton: date => formatDayLabel(date, lang),
					labelGrid: date => formatCaption(date, lang),
					labelWeekday: date => weekdayNames[(date.getDay() + 6) % 7],
					labelNav: () => (lang === 'eu' ? 'Hilabeteak' : 'Meses'),
					labelNext: () =>
						lang === 'eu' ? 'Hurrengo hilabetea' : 'Mes siguiente',
					labelPrevious: () =>
						lang === 'eu' ? 'Aurreko hilabetea' : 'Mes anterior'
				}}
				modifiers={{
					eventRangeStart: rangeStart,
					eventRangeMiddle: rangeMiddle,
					eventRangeEnd: rangeEnd,
					eventSingle: singleEvent
				}}
				modifiersClassNames={{
					eventRangeStart: 'cal-range-start',
					eventRangeMiddle: 'cal-range-middle',
					eventRangeEnd: 'cal-range-end',
					eventSingle: 'cal-single-event'
				}}
			/>
		</div>
	);
}
