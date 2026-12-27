import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatPrice } from '@/utils/format';

describe('formatPrice', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('formats euros using default locale', () => {
		expect(formatPrice(1234)).toBe(
			new Intl.NumberFormat('es-ES', {
				style: 'currency',
				currency: 'EUR',
				useGrouping: true,
				minimumFractionDigits: 0,
				maximumFractionDigits: 2
			}).format(1234)
		);
	});

	it('keeps up to two decimal places', () => {
		expect(formatPrice(12.5, 'es-ES')).toBe(
			new Intl.NumberFormat('es-ES', {
				style: 'currency',
				currency: 'EUR',
				useGrouping: true,
				minimumFractionDigits: 0,
				maximumFractionDigits: 2
			}).format(12.5)
		);
	});

	it('supports custom locales', () => {
		expect(formatPrice(1200, 'eu-ES')).toBe(
			new Intl.NumberFormat('eu-ES', {
				style: 'currency',
				currency: 'EUR',
				useGrouping: true,
				minimumFractionDigits: 0,
				maximumFractionDigits: 2
			}).format(1200)
		);
		expect(formatPrice(1200.5, 'en-US')).toBe(
			new Intl.NumberFormat('en-US', {
				style: 'currency',
				currency: 'EUR',
				useGrouping: true,
				minimumFractionDigits: 0,
				maximumFractionDigits: 2
			}).format(1200.5)
		);
	});

	it('reuses cached Intl.NumberFormat instances per locale', async () => {
		vi.resetModules();
		const OriginalNumberFormat = Intl.NumberFormat;
		const ctorSpy = vi.spyOn(Intl, 'NumberFormat').mockImplementation(function (
			this: Intl.NumberFormat,
			locales?: Intl.LocalesArgument,
			options?: Intl.NumberFormatOptions
		) {
			return new OriginalNumberFormat(locales, options);
		} as unknown as typeof Intl.NumberFormat);

		const formatModule = await import('@/utils/format');

		formatModule.formatPrice(10);
		formatModule.formatPrice(25.5);
		formatModule.formatPrice(100, 'es-ES');
		expect(ctorSpy).toHaveBeenCalledTimes(1);

		formatModule.formatPrice(10, 'eu-ES');
		formatModule.formatPrice(20, 'eu-ES');
		expect(ctorSpy).toHaveBeenCalledTimes(2);
	});
});
