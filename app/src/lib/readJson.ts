/** The one place a response body becomes a typed value: `Response.json()` is
 * typed `any`, so every read goes through here and takes the type its caller
 * names (or its return type gives). A typed cast, not a validator; the types
 * should come from the BFF's DTOs (#3790). */
export async function readJson<T>(source: { json(): Promise<unknown> }): Promise<T> {
	const body: unknown = await source.json();
	return body as T;
}

/**
 * `JSON.parse` returns `any`; this is the same read with the type the caller names.
 */
export function parseJson<T>(text: string): T {
	const body: unknown = JSON.parse(text);
	return body as T;
}
