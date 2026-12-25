import { SvelteMap } from 'svelte/reactivity';
import type { DoulacolorColor } from './bff.generated.js';
import { wrapAt } from './nonEmpty.js';

export type PersonHue = DoulacolorColor;

/**
 * Every color a Doula can be given, in the order the picker shows them
 * (#4589). The soft ones are a tint with dark text and the bold ones a solid,
 * so lightness tells two apart where a color vision deficiency brings their
 * hues together.
 */
export const HUE_NAMES: Readonly<Record<PersonHue, string>> = {
	teal: 'Teal',
	blue: 'Blue',
	green: 'Green',
	violet: 'Violet',
	olive: 'Olive',
	plum: 'Plum',
	sand: 'Sand',
	'bold-teal': 'Bold teal',
	'bold-blue': 'Bold blue',
	'bold-green': 'Bold green',
	'bold-violet': 'Bold violet',
	'bold-olive': 'Bold olive',
	brown: 'Brown',
	slate: 'Slate'
};

export const PERSON_HUES = Object.keys(HUE_NAMES) as PersonHue[];

/**
 * The hues an id gives. A longer list would move people already hashed onto
 * these, so the colors added since are only ever picked.
 */
export const AUTOMATIC_HUES = ['teal', 'blue', 'green', 'violet', 'olive'] as const satisfies readonly PersonHue[];

const SOLID_HUES: ReadonlySet<PersonHue> = new Set(['bold-teal', 'bold-blue', 'bold-green', 'bold-violet', 'bold-olive', 'brown', 'slate']);

const FNV_OFFSET = 0x81_1C_9D_C5;
const FNV_PRIME = 0x01_00_01_93;

/**
 * The hue an id gives a person nobody has picked a color for.
 */
export function automaticHue(id: string): PersonHue {
	let hash = FNV_OFFSET;
	const bytes = new TextEncoder().encode(id);
	for (const byte of bytes) {
		hash ^= byte;
		hash = Math.imul(hash, FNV_PRIME);
	}
	return wrapAt(AUTOMATIC_HUES, hash >>> 0);
}

/*
 * The colors a Practice picked for its Doulas, by the key a circle asks by: a
 * staff id for Staff, a Doula's name for a Client, who is never given the id.
 * The Practice session says them once, so no screen asks for one. Held in
 * memory for the life of the tab and forgotten at sign-out.
 */
const picked = new SvelteMap<string, PersonHue>();

/**
 * The hue a person is drawn in: the picked color, or the automatic one.
 */
export function hueOfPerson(id: string): PersonHue {
	return picked.get(id) ?? automaticHue(id);
}

/**
 * Replaces every color held with what one Practice's session says.
 */
export function rememberPracticeColors(colors: readonly { staffId: string; color: PersonHue }[] = []): void {
	picked.clear();
	for (const { staffId, color } of colors) picked.set(staffId, color);
}

/**
 * Keeps the colors of the Doulas a Client's read names, and drops one that
 * went back to automatic.
 */
export function rememberDoulaColors(doulas: Iterable<{ name: string; color?: PersonHue }>): void {
	for (const { name, color } of doulas) {
		if (color === undefined) picked.delete(name);
		else picked.set(name, color);
	}
}

/**
 * Forgets every picked color, at sign-out and when a session ends.
 */
export function forgetColors(): void {
	picked.clear();
}

export function hueFill(hue: PersonHue): string {
	return `var(--color-person-${hue})`;
}

export function hueText(hue: PersonHue): string {
	return `var(--color-on-person-${hue})`;
}

/**
 * The edge of a mark too small to hold words, which has to stand out from the
 * page by itself: a tint needs its dark partner around it, a solid does not.
 */
export function hueEdge(hue: PersonHue): string {
	return SOLID_HUES.has(hue) ? hueFill(hue) : hueText(hue);
}
