import type { APIRoute } from 'astro';

import { membershipFormSchema } from '@/schemas/membershipForm';
import { sendMembershipEmail } from '@/services/email';
import { checkFormSpam } from '@/utils/formSpam';
import {
	createPayloadTooLargeResponse,
	MAX_FORM_BODY_BYTES,
	readJsonWithLimit
} from '@/utils/requestBodyLimit';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	const bodyResult = await readJsonWithLimit(request, MAX_FORM_BODY_BYTES);

	if (!bodyResult.ok && bodyResult.status === 413) {
		return createPayloadTooLargeResponse();
	}

	const payload = bodyResult.ok ? bodyResult.data : null;
	const parsed = membershipFormSchema.safeParse(payload);

	if (!parsed.success) {
		return Response.json(
			{
				success: false,
				error: parsed.error.issues[0]?.message || 'Invalid form data'
			},
			{ status: 400 }
		);
	}

	const spamCheck = checkFormSpam(parsed.data);

	if (!spamCheck.ok) {
		return Response.json(
			{
				success: false,
				error: 'Invalid form data'
			},
			{ status: 400 }
		);
	}

	const formattedData = {
		...parsed.data,
		birthdate: parsed.data.birthdate.toLocaleDateString('es-ES'),
		language: parsed.data.language,
		infoSpanish: parsed.data.infoSpanish === 'on',
		membership: parsed.data.membership === 'on',
		federation: parsed.data.federation === 'on'
	};

	const emailResult = await sendMembershipEmail(formattedData);

	if (!emailResult.success) {
		return Response.json(
			{
				success: false,
				error: emailResult.error || emailResult.message || 'An error occurred'
			},
			{ status: emailResult.code === 'FORBIDDEN' ? 403 : 500 }
		);
	}

	return Response.json({
		success: true,
		data: {
			message: emailResult.message || 'email-sent-successfully'
		}
	});
};
