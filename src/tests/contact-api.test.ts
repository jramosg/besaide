import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendContactEmailMock = vi.fn();

vi.mock('@/services/email', () => ({
	sendContactEmail: (...args: unknown[]) => sendContactEmailMock(...args)
}));

import { POST } from '@/pages/api/contact';

const validPayload = () => ({
	name: 'Ane Etxebarria',
	email: 'ane@example.com',
	phone: '600123456',
	subject: 'contact.form.subject.other',
	message: 'Kaixo besaide taldea, informazioa behar dut.',
	language: 'eu',
	terms: 'on',
	startedAt: Date.now() - 5000
});

const callPost = (body: string, headers: Record<string, string> = {}) =>
	POST({
		request: new Request('https://besaide.eus/api/contact', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				...headers
			},
			body
		})
	} as Parameters<typeof POST>[0]);

describe('POST /api/contact', () => {
	beforeEach(() => {
		sendContactEmailMock.mockReset();
		sendContactEmailMock.mockResolvedValue({
			success: true,
			message: 'email-sent-successfully'
		});
	});

	it('rejects oversized JSON payloads (>16 KiB) with HTTP 413 before sending email', async () => {
		const oversizedPayload = {
			...validPayload(),
			name: `${' '.repeat(25000)}Ane Etxebarria${' '.repeat(25000)}`,
			message: 'Kaixo besaide taldea, informazioa behar dut. '.repeat(2700)
		};

		const response = await callPost(JSON.stringify(oversizedPayload));

		expect(response.status).toBe(413);
		expect(sendContactEmailMock).not.toHaveBeenCalled();
	});

	it('rejects over-length fields within 16 KiB with HTTP 400 before sending email', async () => {
		const response = await callPost(
			JSON.stringify({
				...validPayload(),
				message: 'Kaixo besaide taldea! '.repeat(100) // >2000 chars, <16 KiB
			})
		);

		expect(response.status).toBe(400);
		const body = await response.json();
		expect(body.error).toBe('maxLength');
		expect(sendContactEmailMock).not.toHaveBeenCalled();
	});

	it('accepts valid payloads and calls sendContactEmail with trimmed data', async () => {
		const response = await callPost(
			JSON.stringify({
				...validPayload(),
				name: '  Ane Etxebarria  '
			})
		);

		expect(response.status).toBe(200);
		expect(sendContactEmailMock).toHaveBeenCalledTimes(1);
		expect(sendContactEmailMock).toHaveBeenCalledWith(
			expect.objectContaining({
				name: 'Ane Etxebarria'
			})
		);
	});
});
