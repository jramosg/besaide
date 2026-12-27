import { describe, expect, it } from 'vitest';

import { contactFormSchema } from '@/schemas/contactForm';

const validPayload = () => ({
	name: 'Jon',
	email: 'jon@example.com',
	website: '',
	startedAt: String(Date.now() - 5000),
	phone: '666777888',
	subject: 'contact.form.subject.membership',
	message: 'Kaixo, bazkidetza informazioa jaso nahi nuke.',
	language: 'eu',
	terms: 'on'
});

describe('contactFormSchema', () => {
	it('accepts a normal contact payload', () => {
		expect(contactFormSchema.safeParse(validPayload()).success).toBe(true);
	});

	it('rejects low-quality contact messages before submit', () => {
		const result = contactFormSchema.safeParse({
			...validPayload(),
			message: 'jkhhlklhk'
		});

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.error.issues[0]?.message).toBe('messageQuality');
		}
	});

	it('trims leading and trailing whitespace on valid string fields', () => {
		const result = contactFormSchema.safeParse({
			...validPayload(),
			name: '  Ane Etxebarria  ',
			email: '  ane@example.com  ',
			phone: '  666777888  ',
			message: '  Kaixo, bazkidetza informazioa jaso nahi nuke.  '
		});

		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.data.name).toBe('Ane Etxebarria');
			expect(result.data.email).toBe('ane@example.com');
			expect(result.data.phone).toBe('666777888');
			expect(result.data.message).toBe(
				'Kaixo, bazkidetza informazioa jaso nahi nuke.'
			);
		}
	});

	it('rejects whitespace-only required fields with required error', () => {
		for (const field of ['name', 'email', 'message'] as const) {
			const result = contactFormSchema.safeParse({
				...validPayload(),
				[field]: '   '
			});

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.error.issues[0]?.message).toBe('required');
			}
		}
	});

	it('rejects heavily whitespace-padded names before spam checks', () => {
		const result = contactFormSchema.safeParse({
			...validPayload(),
			name: `${' '.repeat(250)}Ane Etxebarria${' '.repeat(250)}`
		});

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(result.error.issues[0]?.message).toBe('maxLength');
		}
	});

	it('enforces exact max length boundaries on every string field', () => {
		const maxName = 'Ane Etxebarria '.repeat(5) + 'Ane E'; // 80 chars
		const maxEmail = `${'a'.repeat(60)}@${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(60)}.example.es`; // 254 chars
		const maxPhone = '+34 666 777 888 9990'; // 20 chars
		const maxMessage =
			'Kaixo besaide taldea! '.repeat(90) + 'Eskerrik asko denoi.'; // 2000 chars

		expect(maxName.length).toBe(80);
		expect(maxEmail.length).toBe(254);
		expect(maxPhone.length).toBe(20);
		expect(maxMessage.length).toBe(2000);

		expect(
			contactFormSchema.safeParse({
				...validPayload(),
				name: maxName,
				email: maxEmail,
				phone: maxPhone,
				message: maxMessage
			}).success
		).toBe(true);

		const oversizedCases: Array<[string, string]> = [
			['name', `${maxName}a`],
			['email', `a${maxEmail}`],
			['phone', `${maxPhone}1`],
			['message', `${maxMessage}a`]
		];

		for (const [field, value] of oversizedCases) {
			const result = contactFormSchema.safeParse({
				...validPayload(),
				[field]: value
			});

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.error.issues[0]?.message).toBe('maxLength');
			}
		}
	});
});
