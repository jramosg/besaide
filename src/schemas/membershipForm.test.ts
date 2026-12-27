import { describe, expect, it } from 'vitest';

import { membershipFormSchema } from '@/schemas/membershipForm';

const validPayload = () => ({
	dni: '12345678A',
	website: '',
	startedAt: String(Date.now() - 5000),
	name: 'Ane',
	surnames: 'Etxebarria Agirre',
	birthdate: '1990-05-15',
	address: 'Erdiko Kalea 12, 3. B',
	town: 'Arrasate',
	postalCode: '20500',
	province: 'Gipuzkoa',
	phone1: '600123456',
	phone2: '',
	email: 'ane@example.com',
	infoSpanish: 'off',
	membership: 'on',
	federation: 'off',
	language: 'eu',
	terms: 'on'
});

describe('membershipFormSchema', () => {
	it('accepts a normal membership payload', () => {
		expect(membershipFormSchema.safeParse(validPayload()).success).toBe(true);
	});

	it('trims leading and trailing whitespace on string fields', () => {
		const result = membershipFormSchema.safeParse({
			...validPayload(),
			dni: '  12345678A  ',
			name: '  Ane  ',
			surnames: '  Etxebarria Agirre  ',
			address: '  Erdiko Kalea 12  ',
			town: '  Arrasate  ',
			postalCode: ' 20500 ',
			province: '  Gipuzkoa  ',
			phone1: '  600123456  ',
			phone2: '  600654321  ',
			email: '  ane@example.com  '
		});

		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.dni).toBe('12345678A');
			expect(result.data.name).toBe('Ane');
			expect(result.data.surnames).toBe('Etxebarria Agirre');
			expect(result.data.address).toBe('Erdiko Kalea 12');
			expect(result.data.town).toBe('Arrasate');
			expect(result.data.postalCode).toBe('20500');
			expect(result.data.province).toBe('Gipuzkoa');
			expect(result.data.phone1).toBe('600123456');
			expect(result.data.phone2).toBe('600654321');
			expect(result.data.email).toBe('ane@example.com');
		}
	});

	it('rejects whitespace-only required fields with required error', () => {
		const requiredFields = [
			'dni',
			'name',
			'surnames',
			'birthdate',
			'address',
			'town',
			'postalCode',
			'province',
			'phone1',
			'email'
		] as const;

		for (const field of requiredFields) {
			const result = membershipFormSchema.safeParse({
				...validPayload(),
				[field]: '   '
			});

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.error.issues[0]?.message).toBe('required');
			}
		}
	});

	it('enforces max length boundaries on every string field', () => {
		const maxEmail = `${'a'.repeat(60)}@${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(60)}.example.es`; // 254 chars
		const atMaxPayload = {
			...validPayload(),
			dni: '1'.repeat(20),
			name: 'a'.repeat(80),
			surnames: 'b'.repeat(120),
			address: 'c'.repeat(200),
			town: 'd'.repeat(100),
			province: 'e'.repeat(100),
			phone1: '6'.repeat(20),
			phone2: '7'.repeat(20),
			email: maxEmail
		};

		expect(membershipFormSchema.safeParse(atMaxPayload).success).toBe(true);

		const overMaxFields: Array<[keyof typeof atMaxPayload, string]> = [
			['dni', '1'.repeat(21)],
			['name', 'a'.repeat(81)],
			['surnames', 'b'.repeat(121)],
			['address', 'c'.repeat(201)],
			['town', 'd'.repeat(101)],
			['province', 'e'.repeat(101)],
			['phone1', '6'.repeat(21)],
			['phone2', '7'.repeat(21)],
			['email', `a${maxEmail}`]
		];

		for (const [field, value] of overMaxFields) {
			const result = membershipFormSchema.safeParse({
				...validPayload(),
				[field]: value
			});

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.error.issues[0]?.message).toBe('maxLength');
			}
		}
	});

	it('rejects heavily whitespace-padded names', () => {
		const result = membershipFormSchema.safeParse({
			...validPayload(),
			name: `${' '.repeat(250)}Ane${' '.repeat(250)}`
		});

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.error.issues[0]?.message).toBe('maxLength');
		}
	});
});
