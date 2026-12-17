import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatEventDate, formatMonthLong } from '@/utils/date';

describe('formatEventDate', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('formats single-day date in Spanish', () => {
		const start = new Date('2026-02-08T10:00:00.000Z');
		const month = start.toLocaleDateString('es-ES', { month: 'long' });

		expect(formatEventDate(start, null, 'es')).toBe(`8 de ${month}`);
	});

	it('formats single-day date in Basque', () => {
		const start = new Date('2026-02-08T10:00:00.000Z');
		const month = start.toLocaleDateString('eu-ES', { month: 'long' });

		expect(formatEventDate(start, null, 'eu')).toBe(`${month}k 8`);
	});

	it('formats same-month range in Spanish', () => {
		const start = new Date('2026-02-08T10:00:00.000Z');
		const end = new Date('2026-02-09T10:00:00.000Z');
		const month = start.toLocaleDateString('es-ES', { month: 'long' });

		expect(formatEventDate(start, end, 'es')).toBe(`8-9 de ${month}`);
	});

	it('formats same-month range in Basque', () => {
		const start = new Date('2026-02-08T10:00:00.000Z');
		const end = new Date('2026-02-09T10:00:00.000Z');
		const month = start.toLocaleDateString('eu-ES', { month: 'long' });

		expect(formatEventDate(start, end, 'eu')).toBe(`${month}k 8-9`);
	});

	it('formats cross-month range in Basque', () => {
		const start = new Date('2026-02-28T10:00:00.000Z');
		const end = new Date('2026-03-02T10:00:00.000Z');
		const startMonth = start.toLocaleDateString('eu-ES', { month: 'long' });
		const endMonth = end.toLocaleDateString('eu-ES', { month: 'long' });

		expect(formatEventDate(start, end, 'eu')).toBe(
			`${startMonth}k 28 - ${endMonth}k 2`
		);
	});

	it('formats cross-year same-month range in Spanish and Basque', () => {
		const start = new Date('2026-02-28T10:00:00.000Z');
		const end = new Date('2027-02-02T10:00:00.000Z');
		const esMonth = start.toLocaleDateString('es-ES', { month: 'long' });
		const euMonth = start.toLocaleDateString('eu-ES', { month: 'long' });

		expect(formatEventDate(start, end, 'es')).toBe(
			`28 ${esMonth} - 2 ${esMonth}`
		);
		expect(formatEventDate(start, end, 'eu')).toBe(
			`${euMonth}k 28 - ${euMonth}k 2`
		);
	});

	it('formats long month names for all supported locales', () => {
		const date = new Date('2026-02-08T10:00:00.000Z');

		for (const locale of ['eu', 'es', 'eu-ES', 'es-ES'] as const) {
			expect(formatMonthLong(date, locale)).toBe(
				new Intl.DateTimeFormat(locale, { month: 'long' }).format(date)
			);
		}
	});

	it('caches Intl.DateTimeFormat per locale and skips endMonth formatting on same-month ranges', async () => {
		vi.resetModules();
		const OriginalDateTimeFormat = Intl.DateTimeFormat;
		const formatSpies: Array<ReturnType<typeof vi.fn>> = [];
		const ctorSpy = vi
			.spyOn(Intl, 'DateTimeFormat')
			.mockImplementation(function (
				this: Intl.DateTimeFormat,
				locales?: Intl.LocalesArgument,
				options?: Intl.DateTimeFormatOptions
			) {
				const instance = new OriginalDateTimeFormat(locales, options);
				const formatSpy = vi.fn((date?: Date | number) =>
					instance.format(date)
				);
				formatSpies.push(formatSpy);
				return {
					format: formatSpy
				} as unknown as Intl.DateTimeFormat;
			} as unknown as typeof Intl.DateTimeFormat);

		const dateModule = await import('@/utils/date');
		const start = new Date('2026-02-08T10:00:00.000Z');
		const sameMonthEnd = new Date('2026-02-09T10:00:00.000Z');
		const nextMonthEnd = new Date('2026-03-02T10:00:00.000Z');

		dateModule.formatEventDate(start, sameMonthEnd, 'es');
		dateModule.formatEventDate(start, sameMonthEnd, 'es');
		expect(ctorSpy).toHaveBeenCalledTimes(1);
		expect(formatSpies[0]).toHaveBeenCalledTimes(2);

		dateModule.formatEventDate(start, nextMonthEnd, 'es');
		expect(ctorSpy).toHaveBeenCalledTimes(1);
		expect(formatSpies[0]).toHaveBeenCalledTimes(4);

		dateModule.formatMonthLong(start, 'eu');
		dateModule.formatMonthLong(nextMonthEnd, 'eu');
		expect(ctorSpy).toHaveBeenCalledTimes(2);
	});
});
