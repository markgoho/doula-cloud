import type { Fetcher } from './fetcher.js';

/**
 * Runs a read made through a `Fetcher` and, when it throws after the
 * service answered with a failure, puts that answer's status on the error,
 * so a held page can tell a refusal (401, 403, 404) from a read that could
 * not be made (`isRefusedRead`). The loaders throw a plain `Error` with the
 * response's words, which carries no status of its own.
 */
export async function readWithStatus<Value>(
	fetcher: Fetcher,
	read: (fetcher: Fetcher) => Promise<Value>
): Promise<Value> {
	let status: number | undefined;
	try {
		return await read(async (...request: Parameters<Fetcher>) => {
			const response = await fetcher(...request);
			if (!response.ok) status = response.status;
			return response;
		});
	} catch (error) {
		if (status !== undefined && error instanceof Error) Object.assign(error, { status });
		throw error;
	}
}
