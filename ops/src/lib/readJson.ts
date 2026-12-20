// A typed cast, not a validator; the types should come from the BFF's DTOs (#3790).
export async function readJson<T>(source: { json(): Promise<unknown> }): Promise<T> {
	const body: unknown = await source.json();
	return body as T;
}

export function parseJson<T>(text: string): T {
	const body: unknown = JSON.parse(text);
	return body as T;
}
