export const MAX_FORM_BODY_BYTES = 16 * 1024; // 16 KiB

export type ReadJsonResult =
	{ ok: true; data: unknown } | { ok: false; status: 400 | 413 };

export const createPayloadTooLargeResponse = () =>
	Response.json(
		{
			success: false,
			error: 'Payload too large'
		},
		{ status: 413 }
	);

const hasOversizedContentLength = (request: Request, maxBytes: number) => {
	const header = request.headers.get('content-length');
	if (header === null) return false;

	const contentLength = Number(header);
	return Number.isFinite(contentLength) && contentLength > maxBytes;
};

export const isRequestBodyTooLarge = async (
	request: Request,
	maxBytes = MAX_FORM_BODY_BYTES
): Promise<boolean> => {
	if (hasOversizedContentLength(request, maxBytes)) {
		return true;
	}

	if (!request.body) {
		return false;
	}

	const cloned = request.clone();
	const reader = cloned.body?.getReader();
	if (!reader) {
		return false;
	}

	let totalBytes = 0;

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;

			totalBytes += value.byteLength;
			if (totalBytes > maxBytes) {
				await Promise.allSettled([reader.cancel(), request.body.cancel()]);
				return true;
			}
		}
	} finally {
		reader.releaseLock();
	}

	return false;
};

export const readJsonWithLimit = async (
	request: Request,
	maxBytes = MAX_FORM_BODY_BYTES
): Promise<ReadJsonResult> => {
	if (hasOversizedContentLength(request, maxBytes)) {
		return { ok: false, status: 413 };
	}

	if (!request.body) {
		return { ok: false, status: 400 };
	}

	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let totalBytes = 0;

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;

			totalBytes += value.byteLength;
			if (totalBytes > maxBytes) {
				await reader.cancel().catch(() => {});
				return { ok: false, status: 413 };
			}

			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}

	const buffer = new Uint8Array(totalBytes);
	let offset = 0;
	for (const chunk of chunks) {
		buffer.set(chunk, offset);
		offset += chunk.byteLength;
	}

	try {
		const text = new TextDecoder().decode(buffer);
		return { ok: true, data: JSON.parse(text) };
	} catch {
		return { ok: false, status: 400 };
	}
};
