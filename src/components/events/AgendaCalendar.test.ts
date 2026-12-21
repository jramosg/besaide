import { describe, expect, it, vi } from 'vitest';
import type { CalendarEvent } from '@/types/CalendarEvent';
import {
	buildCalendarViewModel,
	datesCoveredByEvent,
	formatEuDayHeader,
	formatEuTitle,
	loadCalendarLocale,
	shouldApplyInitialFilters
} from './AgendaCalendar';

const { renderSpy, unmountSpy, createRootSpy } = vi.hoisted(() => {
	const render = vi.fn();
	const unmount = vi.fn();
	const createRoot = vi.fn(() => ({ render, unmount }));
	return { renderSpy: render, unmountSpy: unmount, createRootSpy: createRoot };
});

vi.mock('react-dom/client', () => ({
	createRoot: createRootSpy
}));

const sampleEvents: CalendarEvent[] = [
	{
		id: 'anboto',
		title: 'Anboto',
		start: '2026-05-10',
		end: '2026-05-12',
		url: '/agenda/2026/anboto',
		type: 'mountain',
		isPast: false
	},
	{
		id: 'gala',
		title: 'Urteurren ekitaldia',
		start: '2026-05-11',
		url: '/agenda/2026/gala',
		type: 'event',
		isPast: false
	},
	{
		id: 'ikastaroa',
		title: 'Orientazio ikastaroa',
		start: '2026-05-11T09:00:00.000Z',
		end: '2026-05-11T12:00:00.000Z',
		url: '/agenda/2026/ikastaroa',
		type: 'course',
		isPast: true
	}
];

describe('AgendaCalendar view model & single-pass date expansion', () => {
	it('calls datesCoveredByEvent once per filtered event', () => {
		const expandSpy = vi.fn(datesCoveredByEvent);

		const { dayDataByDate, fullCalendarEvents } = buildCalendarViewModel(
			sampleEvents,
			expandSpy
		);

		expect(expandSpy).toHaveBeenCalledTimes(sampleEvents.length);
		expect(fullCalendarEvents).toHaveLength(4);

		expect(dayDataByDate.get('2026-05-10')).toEqual({
			primary: 'mountain',
			secondary: []
		});
		// Priority order: event > mountain > course
		expect(dayDataByDate.get('2026-05-11')).toEqual({
			primary: 'event',
			secondary: ['mountain', 'course']
		});

		const expandedDay1 = fullCalendarEvents.find(
			evt => evt.id === 'anboto-0-2026-05-10'
		);
		const expandedDay2 = fullCalendarEvents.find(
			evt => evt.id === 'anboto-1-2026-05-11'
		);
		const pastCourse = fullCalendarEvents.find(evt => evt.id === 'ikastaroa');

		expect(expandedDay1?.extendedProps).toEqual({
			type: 'mountain',
			secondaryTypes: []
		});
		expect(expandedDay2?.extendedProps).toEqual({
			type: 'mountain',
			secondaryTypes: ['event', 'course']
		});
		expect(pastCourse?.className).toBe(
			'fc-event fc-event--course fc-event--past'
		);
		expect(pastCourse?.display).toBe('block');
	});

	it('skips initial filter state update under default filters', () => {
		expect(shouldApplyInitialFilters('', 'every')).toBe(false);
		expect(shouldApplyInitialFilters('   ', 'every')).toBe(false);
		expect(shouldApplyInitialFilters('', '')).toBe(false);
		expect(shouldApplyInitialFilters('anboto', 'every')).toBe(true);
		expect(shouldApplyInitialFilters('', 'mountain')).toBe(true);
		expect(shouldApplyInitialFilters('anboto', 'mountain')).toBe(true);
	});
});

describe('AgendaCalendar localization & formatting', () => {
	it('formats Basque custom short month and weekday names', () => {
		expect(formatEuTitle({ date: { month: 0, year: 2026 } })).toBe('Urt. 2026');
		expect(formatEuTitle({ date: { month: 11, year: 2026 } })).toBe(
			'Abe. 2026'
		);
		expect(formatEuDayHeader({ dow: 0 })).toBe('Ig.');
		expect(formatEuDayHeader({ dow: 1 })).toBe('Al.');
		expect(formatEuDayHeader({ dow: 6 })).toBe('Lr.');
	});

	it('dynamically loads only the requested locale', async () => {
		const eu = await loadCalendarLocale('eu');
		const es = await loadCalendarLocale('es');

		expect(eu.code).toBe('eu');
		expect(es.code).toBe('es');
	});
});

describe('mountAgendaCalendar lazy mount helper', () => {
	it('mounts AgendaCalendar with the active locale and returns an unmount callback', async () => {
		createRootSpy.mockClear();
		renderSpy.mockClear();
		unmountSpy.mockClear();

		const { mountAgendaCalendar } = await import('./mountAgendaCalendar');
		const fakeContainer = {} as HTMLElement;

		const unmount = await mountAgendaCalendar(fakeContainer, {
			events: sampleEvents,
			lang: 'eu'
		});

		expect(createRootSpy).toHaveBeenCalledTimes(1);
		expect(createRootSpy).toHaveBeenCalledWith(fakeContainer);
		expect(renderSpy).toHaveBeenCalledTimes(1);
		const renderedElement = renderSpy.mock.calls[0][0];
		expect(renderedElement.props.lang).toBe('eu');
		expect(renderedElement.props.events).toBe(sampleEvents);
		expect(renderedElement.props.initialLocale?.code).toBe('eu');

		unmount();
		expect(unmountSpy).toHaveBeenCalledTimes(1);
	});
});
