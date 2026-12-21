import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendMembershipEmailMock = vi.fn();

vi.mock('@/services/email', () => ({
	sendMembershipEmail: (...args: unknown[]) => sendMembershipEmailMock(...args)
}));

import { POST } from '@/pages/api/membership';

const validPayload = () => ({
	dni: '12345678A',
	name: 'Ane',
	surnames: 'Etxebarria Agirre',
	birthdate: '1990-05-15',
	address: 'Erdiko Kalea 12',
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
	terms: 'on',
	startedAt: Date.now() - 5000
});

const callPost = (body: string, headers: Record<string, string> = {}) =>
	POST({
		request: new Request('https://besaide.eus/api/membership', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				...headers
			},
			body
		})
	} as Parameters<typeof POST>[0]);

describe('POST /api/membership', () => {
	beforeEach(() => {
		sendMembershipEmailMock.mockReset();
		sendMembershipEmailMock.mockResolvedValue({
			success: true,
			message: 'email-sent-successfully'
		});
	});

	it('rejects oversized JSON payloads (>16 KiB) with HTTP 413 before sending email', async () => {
		const oversizedPayload = {
			...validPayload(),
			address: 'Erdiko Kalea 12 '.repeat(2000)
		};

		const response = await callPost(JSON.stringify(oversizedPayload));

		expect(response.status).toBe(413);
		expect(sendMembershipEmailMock).not.toHaveBeenCalled();
	});

	it('rejects over-length fields within 16 KiB with HTTP 400 before sending email', async () => {
		const response = await callPost(
			JSON.stringify({
				...validPayload(),
				address: 'a'.repeat(201)
			})
		);

		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.error).toBe('maxLength');
		expect(sendMembershipEmailMock).not.toHaveBeenCalled();
	});

	it('accepts valid payloads and calls sendMembershipEmail with trimmed data', async () => {
		const response = await callPost(
			JSON.stringify({
				...validPayload(),
				name: '  Ane  ',
				surnames: '  Etxebarria Agirre  '
			})
		);

		expect(response.status).toBe(200);
		expect(sendMembershipEmailMock).toHaveBeenCalledTimes(1);
		expect(sendMembershipEmailMock).toHaveBeenCalledWith(
			expect.objectContaining({
				name: 'Ane',
				surnames: 'Etxebarria Agirre'
			})
		);
	});
});
