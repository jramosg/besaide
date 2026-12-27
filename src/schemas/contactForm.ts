import { z, type infer as ZodInfer } from 'astro/zod';

import { isLowQualityText, isSuspiciousName } from '@/utils/formSpam';

export const contactFormSchema = z.object({
	name: z
		.string()
		.max(80, 'maxLength')
		.trim()
		.min(1, 'required')
		.pipe(
			z.string().refine(value => !isSuspiciousName(value), {
				message: 'fieldQuality'
			})
		),
	email: z
		.string()
		.max(254, 'maxLength')
		.trim()
		.min(1, 'required')
		.pipe(z.email('email')),
	website: z.string().max(0).optional(),
	startedAt: z.coerce.number().optional(),
	phone: z
		.string()
		.max(20, 'maxLength')
		.trim()
		.pipe(z.string().min(9, 'phone').or(z.literal('')))
		.optional(),
	subject: z.enum(
		[
			'contact.form.subject.membership',
			'contact.form.subject.services',
			'contact.form.subject.activities',
			'contact.form.subject.rental',
			'contact.form.subject.shelter',
			'contact.form.subject.other',
			'{{subject}}'
		],
		{ error: 'required' }
	),
	message: z
		.string()
		.max(2000, 'maxLength')
		.trim()
		.min(1, { error: 'required' })
		.pipe(
			z.string().refine(value => !isLowQualityText(value), {
				message: 'messageQuality'
			})
		),
	language: z.enum(['es', 'eu']).default('eu'),
	terms: z.literal('on', { error: 'terms.required' })
});

export type ContactFormData = ZodInfer<typeof contactFormSchema>;
