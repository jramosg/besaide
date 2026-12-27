const priceFormatters = new Map<string, Intl.NumberFormat>();
const PRICE_FORMAT_OPTIONS: Intl.NumberFormatOptions = {
	style: 'currency',
	currency: 'EUR',
	useGrouping: true,
	minimumFractionDigits: 0,
	maximumFractionDigits: 2
};

/**
 * Formats a number as a localized price string
 * @param value - The number to format
 * @param locale - The locale to use for formatting (default: 'es-ES')
 * @returns Formatted number string
 */
export function formatPrice(value: number, locale: string = 'es-ES'): string {
	let formatter = priceFormatters.get(locale);
	if (!formatter) {
		formatter = new Intl.NumberFormat(locale, PRICE_FORMAT_OPTIONS);
		priceFormatters.set(locale, formatter);
	}
	return formatter.format(Number(value));
}
