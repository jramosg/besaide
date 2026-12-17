export type MonthFormatterLocale = 'eu' | 'es' | 'eu-ES' | 'es-ES';

const monthFormatters = new Map<MonthFormatterLocale, Intl.DateTimeFormat>();

/**
 * Formats the full localized month name for a date using a cached Intl.DateTimeFormat instance
 * @param date - The date to format
 * @param locale - Locale tag ('eu', 'es', 'eu-ES', or 'es-ES')
 * @returns Localized long month name
 */
export function formatMonthLong(
	date: Date,
	locale: MonthFormatterLocale
): string {
	let formatter = monthFormatters.get(locale);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat(locale, { month: 'long' });
		monthFormatters.set(locale, formatter);
	}
	return formatter.format(date);
}

/**
 * Formats an event date or date range in Basque or Spanish
 * @param startDate - The event start date
 * @param endDate - Optional end date for multi-day events
 * @param lang - Language code ('eu' or 'es')
 * @returns Formatted date string
 */
export function formatEventDate(
	startDate: Date,
	endDate: Date | null,
	lang: 'eu' | 'es'
): string {
	const locale: MonthFormatterLocale = lang === 'eu' ? 'eu-ES' : 'es-ES';

	const startDay = startDate.getDate();
	const startMonth = formatMonthLong(startDate, locale);

	if (!endDate) {
		// single-day event
		return lang === 'es'
			? `${startDay} de ${startMonth}`
			: `${startMonth}k ${startDay}`;
	}

	const endDay = endDate.getDate();

	const sameMonth =
		startDate.getMonth() === endDate.getMonth() &&
		startDate.getFullYear() === endDate.getFullYear();

	if (sameMonth) {
		// Show compact range within same month: "OTSAILAK 8-9" or "8-9 de febrero"
		return lang === 'es'
			? `${startDay}-${endDay} de ${startMonth}`
			: `${startMonth}k ${startDay}-${endDay}`;
	}

	const endMonth = formatMonthLong(endDate, locale);

	// Different months: show both sides of the range
	if (lang === 'es') {
		return `${startDay} ${startMonth} - ${endDay} ${endMonth}`;
	}

	// For Basque, keep a readable order similar to "otsailak 8 - martxoak 9"
	return `${startMonth}k ${startDay} - ${endMonth}k ${endDay}`;
}
