import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import skeletonCss from '@fullcalendar/react/skeleton.css?inline';
import themeCss from '@fullcalendar/react/themes/classic/theme.css?inline';
import paletteCss from '@fullcalendar/react/themes/classic/palette.css?inline';
import calendarCss from '@/styles/calendar.css?inline';
import AgendaCalendar, {
	loadCalendarLocale,
	type AgendaCalendarProps
} from './AgendaCalendar';

const CALENDAR_STYLE_ID = 'agenda-calendar-styles';

function ensureCalendarStyles(): void {
	if (typeof document === 'undefined') return;
	if (document.getElementById(CALENDAR_STYLE_ID)) return;

	const style = document.createElement('style');
	style.id = CALENDAR_STYLE_ID;
	style.textContent = `${skeletonCss}\n${themeCss}\n${paletteCss}\n${calendarCss}`;
	document.head.appendChild(style);
}

export async function mountAgendaCalendar(
	container: HTMLElement,
	props: Omit<AgendaCalendarProps, 'initialLocale'>
): Promise<() => void> {
	ensureCalendarStyles();
	const initialLocale = await loadCalendarLocale(props.lang);
	const root = createRoot(container);
	root.render(createElement(AgendaCalendar, { ...props, initialLocale }));

	return () => {
		root.unmount();
	};
}
