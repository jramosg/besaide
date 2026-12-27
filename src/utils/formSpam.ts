const minimumCompletionMs = 3500;
const maximumAgeMs = 1000 * 60 * 60 * 3;

export const MAX_NAME_LENGTH = 80;
export const MAX_SURNAMES_LENGTH = 120;
export const MAX_MESSAGE_LENGTH = 2000;

type SpamCheckResult =
	| {
			ok: true;
	  }
	| {
			ok: false;
			reason: string;
	  };

const normalize = (value: string) => value.trim();

const hasMostlyConsonants = (value: string) => {
	const letters = normalize(value)
		.toLowerCase()
		.replace(/[^a-záéíóúüñàèìòùâêîôûäëïöü]/gi, '');

	if (letters.length < 8) return false;

	const vowels = letters.match(/[aeiouáéíóúüàèìòùâêîôûäëïö]/g)?.length ?? 0;
	return vowels / letters.length < 0.18;
};

const hasLongConsonantRun = (value: string) =>
	/[bcdfghjklmnpqrstvwxyzñ]{5,}/i.test(value);

const hasRepeatedCharacters = (value: string) => /(.)\1{5,}/i.test(value);

const hasUrl = (value: string) =>
	/https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|info|ru|cn|xyz|top)\b/i.test(
		value
	);

export const isLowQualityText = (
	value: string,
	maxLength = MAX_MESSAGE_LENGTH
) => {
	if (value.length > maxLength) return true;
	const text = normalize(value);
	return (
		text.length < 10 ||
		hasMostlyConsonants(text) ||
		hasLongConsonantRun(text) ||
		hasRepeatedCharacters(text)
	);
};

export const isSuspiciousName = (
	value: string,
	maxLength = MAX_NAME_LENGTH
) => {
	if (value.length > maxLength) return true;
	const text = normalize(value);
	return (
		text.length > maxLength ||
		hasMostlyConsonants(text) ||
		hasLongConsonantRun(text) ||
		hasRepeatedCharacters(text) ||
		hasUrl(text)
	);
};

type ProtectedFormData = {
	name: string;
	website?: string;
	startedAt?: number;
	message?: string;
	surnames?: string;
};

export const checkFormSpam = (data: ProtectedFormData): SpamCheckResult => {
	if (data.website) return { ok: false, reason: 'honeypot' };

	const now = Date.now();
	if (
		!data.startedAt ||
		data.startedAt > now ||
		now - data.startedAt < minimumCompletionMs ||
		now - data.startedAt > maximumAgeMs
	) {
		return { ok: false, reason: 'timing' };
	}

	if (
		isSuspiciousName(data.name, MAX_NAME_LENGTH) ||
		(data.surnames && isSuspiciousName(data.surnames, MAX_SURNAMES_LENGTH)) ||
		(data.message && isLowQualityText(data.message, MAX_MESSAGE_LENGTH))
	) {
		return { ok: false, reason: 'low-quality-content' };
	}

	return { ok: true };
};
