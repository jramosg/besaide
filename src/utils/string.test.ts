import { describe, expect, it } from 'vitest';
import {
	capitalizeFirstLetter,
	parseMultilineList,
	slugify
} from '@/utils/string';

describe('slugify', () => {
	it('converts text to lowercase hyphenated slug', () => {
		expect(slugify('Kaixo Besaide Taldea')).toBe('kaixo-besaide-taldea');
	});

	it('normalizes special characters and trims separators', () => {
		expect(slugify('  AÑO ñandú !!  ')).toBe('ano-nand');
	});

	it('collapses repeated separators', () => {
		expect(slugify('foo   bar---baz')).toBe('foo-bar-baz');
	});
});

describe('capitalizeFirstLetter', () => {
	it('capitalizes first character and keeps the rest', () => {
		expect(capitalizeFirstLetter('besaide')).toBe('Besaide');
	});

	it('returns empty string unchanged', () => {
		expect(capitalizeFirstLetter('')).toBe('');
	});
});

describe('parseMultilineList', () => {
	it('returns empty array for nullish, empty, or whitespace-only inputs', () => {
		expect(parseMultilineList(undefined)).toEqual([]);
		expect(parseMultilineList(null)).toEqual([]);
		expect(parseMultilineList('')).toEqual([]);
		expect(parseMultilineList('   \n  \r\n  ')).toEqual([]);
	});

	it('returns single item array for single-line mountain string', () => {
		expect(parseMultilineList('Anboto, 1331 m')).toEqual(['Anboto, 1331 m']);
	});

	it('splits multiline strings on LF and CRLF and ignores blank lines', () => {
		expect(
			parseMultilineList(
				'  Peña Redonda, 1991 m  \n\n\r\n  Pico Almonga, 1558 m\r\n'
			)
		).toEqual(['Peña Redonda, 1991 m', 'Pico Almonga, 1558 m']);
	});

	it('strips leading bullet markers while preserving internal hyphens', () => {
		expect(
			parseMultilineList(
				'- Elgea-Bizkarlatza\n* Pagobedeinkatugaina\n• Makatzagain-Leintz Gatzaga'
			)
		).toEqual([
			'Elgea-Bizkarlatza',
			'Pagobedeinkatugaina',
			'Makatzagain-Leintz Gatzaga'
		]);
	});
});
