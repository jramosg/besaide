import { z, type infer as ZodInfer } from 'astro/zod';

export const membershipFormSchema = z.object({
	dni: z.string().max(20, 'maxLength').trim().min(1, 'required'),
	website: z.string().max(0).optional(),
	startedAt: z.coerce.number().optional(),
	name: z.string().max(80, 'maxLength').trim().min(1, 'required'),
	surnames: z.string().max(120, 'maxLength').trim().min(1, 'required'),
	birthdate: z
		.string()
		.max(30, 'maxLength')
		.trim()
		.min(1, 'required')
		.pipe(z.coerce.date({ error: 'required' })),
	address: z.string().max(200, 'maxLength').trim().min(1, 'required'),
	town: z.string().max(100, 'maxLength').trim().min(1, 'required'),
	postalCode: z
		.string()
		.max(10, 'postalCodeLength')
		.trim()
		.min(1, 'required')
		.length(5, 'postalCodeLength')
		.regex(/^\d{5}$/u, 'postalCodeInvalid'),
	province: z.string().max(100, 'maxLength').trim().min(1, 'required'),
	phone1: z
		.string()
		.max(20, 'maxLength')
		.trim()
		.min(1, 'required')
		.min(9, 'phone'),
	phone2: z
		.string()
		.max(20, 'maxLength')
		.trim()
		.pipe(z.string().min(9, 'phone').or(z.literal('')))
		.optional(),
	email: z
		.string()
		.max(254, 'maxLength')
		.trim()
		.min(1, 'required')
		.pipe(z.email('email')),
	infoSpanish: z.enum(['on', 'off']).default('off'),
	membership: z.enum(['on', 'off']).default('off'),
	federation: z.enum(['on', 'off']).default('off'),
	language: z.enum(['es', 'eu']).default('eu'),
	terms: z.literal('on', { error: 'terms.required' })
});

export type MembershipFormData = ZodInfer<typeof membershipFormSchema>;
