export const PERSON_HUES = ['teal', 'blue', 'green', 'violet', 'olive'] as const;

export type PersonHue = (typeof PERSON_HUES)[number];

const FNV_OFFSET = 0x81_1C_9D_C5;
const FNV_PRIME = 0x01_00_01_93;

export function hueOfPerson(id: string): PersonHue {
	let hash = FNV_OFFSET;
	const bytes = new TextEncoder().encode(id);
	for (const byte of bytes) {
		hash ^= byte;
		hash = Math.imul(hash, FNV_PRIME);
	}
	return PERSON_HUES[(hash >>> 0) % PERSON_HUES.length]!; // #3797: the modulus keeps the index inside the list
}
