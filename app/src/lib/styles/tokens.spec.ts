import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defined } from '#testing/defined.js';
import { AUTOMATIC_HUES, PERSON_HUES, hueEdge } from '#lib/personHue.js';

/*
 * The contrast gate for `tokens.css` -- wayfinder #417.
 *
 * The design brief sets two floors and calls them non-negotiable: WCAG 2.2
 * SC 1.4.3 at 4.5:1 for body text, and SC 1.4.11 at 3:1 for the boundary of
 * a user-interface component. The brief then broke both, because a palette
 * written by eye cannot be checked by eye. This file is why #417's answer is
 * "verified" rather than "asserted": edit a value and the arithmetic runs.
 *
 * Note what SC 1.4.11 does NOT cover: a decorative divider is neither a
 * UI component nor a meaningful graphic, so `outline-variant` is exempt and
 * is deliberately absent from the 3:1 assertions. Requiring 3:1 there would
 * drag the hairline to a mid-gray and destroy the direction's "containers
 * are declared by an edge, never a fill or a shadow".
 */

const source = readFileSync(new URL('tokens.css', import.meta.url), 'utf8');

type Oklch = { l: number; c: number; h: number };
type Rgb = [number, number, number];

// Every `--name: value` pair inside the block opened by `selector`.
function block(selector: string): Map<string, string> {
	const start = source.indexOf(`${selector} {`);
	if (start === -1) throw new Error(`No block for selector: ${selector}`);
	const body = source.slice(start + selector.length + 2, source.indexOf('}', start));
	const declarations = new Map<string, string>();
	for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
		declarations.set(defined(name), defined(value).trim().replaceAll(/\s+/g, ' '));
	}
	return declarations;
}

// The `color-scheme` value declared directly inside the block opened by
// `selector`. Not a custom property, so `block()`'s `--name: value` regex
// does not see it.
function colorScheme(selector: string): string {
	const start = source.indexOf(`${selector} {`);
	if (start === -1) throw new Error(`No block for selector: ${selector}`);
	const body = source.slice(start, source.indexOf('}', start));
	const match = /\bcolor-scheme\s*:\s*([\w ]+?)\s*;/.exec(body);
	if (!match) throw new Error(`No color-scheme declared in ${selector}`);
	return defined(match[1]);
}

function parseOklch(value: string): Oklch {
	const match = /^oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(value);
	if (!match) throw new Error(`Not a plain oklch() value: ${value}`);
	return { l: Number(match[1]) / 100, c: Number(match[2]), h: Number(match[3]) };
}

// OKLab -> linear sRGB, then gamma-encode and clamp to the sRGB gamut.
function toSrgb({ l, c, h }: Oklch): [number, number, number] {
	const hRad = (h * Math.PI) / 180;
	const a = c * Math.cos(hRad);
	const b = c * Math.sin(hRad);
	const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;

	const linear = [
		4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
		-1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
		-0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short
	];

	return linear.map((channel) => {
		const encoded =
			channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055;
		return Math.min(1, Math.max(0, encoded));
	}) as [number, number, number];
}

function toLinear(value: string): Rgb {
	return toSrgb(parseOklch(value)).map((channel) =>
		channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
	) as Rgb;
}

// WCAG 2.x relative luminance, which is defined on gamma-encoded sRGB.
function luminance(value: string): number {
	const [r, g, b] = toLinear(value);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [high, low] = [luminance(a), luminance(b)].toSorted((x, y) => y - x) as [number, number];
	return (high + 0.05) / (low + 0.05);
}

function colorNamesIn(declarations: Map<string, string>): string[] {
	return declarations
		.keys()
		.filter((name) => name.startsWith('--color-'))
		.toArray()
		.toSorted((a, b) => a.localeCompare(b));
}

const root = block(':root');

// A color token is `light-dark(<light>, <dark>)`: the two halves, in order.
function halves(value: string): [string, string] | undefined {
	const match = /^light-dark\((oklch\([^)]*\)), (oklch\([^)]*\))\)$/.exec(value);
	return match ? [defined(match[1]), defined(match[2])] : undefined;
}

function half(index: 0 | 1): Map<string, string> {
	return new Map(
		[...root].map(([name, value]) => [
			name,
			name.startsWith('--color-') ? (halves(value)?.[index] ?? value) : value
		])
	);
}

const light = half(0);
const dark = half(1);
const shell = new Map([...dark, ...block('[data-shell]')]);

const themes = [
	['light', light],
	['dark', dark],
	['the shell (top bars, in both themes)', shell]
] as const;

// Anything a person can end up reading text on top of.
const textGrounds = [
	'--color-surface-bright',
	'--color-surface-dim',
	'--color-surface',
	'--color-surface-container',
	'--color-surface-container-high',
	'--color-surface-container-highest',
	'--color-raised-bright',
	'--color-raised-container',
	'--color-raised-container-high',
	'--color-raised-container-highest',
	'--color-primary-container'
];

const bodyTextRoles = [
	'--color-on-surface',
	'--color-on-surface-variant',
	'--color-on-surface-muted',
	'--color-primary',
	'--color-error',
	'--color-status',
	'--color-info',
	'--color-warning',
	'--color-neutral'
];

describe('tokens.css is authored in OKLCH only', () => {
	/* Checks declaration values, not the whole file: issue references like
	   #417 in a comment are valid hex characters and are not colors. */
	it.each(themes)('%s declares every --color-* as a plain oklch()', (_name, palette) => {
		const offenders = [...palette]
			.filter(([name]) => name.startsWith('--color-'))
			.filter(([, value]) => !/^oklch\([\d.]+% [\d.]+ [\d.]+\)$/.test(value));
		expect(offenders).toStrictEqual([]);
	});
});

describe('each color token is declared once, for both themes', () => {
	it('declares every --color-* on :root as light-dark() of two oklch() values', () => {
		const offenders = [...root]
			.filter(([name]) => name.startsWith('--color-'))
			.filter(([, value]) => halves(value) === undefined)
			.map(([name]) => name);
		expect(offenders).toStrictEqual([]);
	});

	it('gives the shell a value only where it differs from the dark theme, and only for a color token the page declares', () => {
		const overrides = block('[data-shell]');
		const repeated = [...overrides].filter(([name, value]) => dark.get(name) === value).map(([name]) => name);
		expect(repeated).toStrictEqual([]);
		expect(colorNamesIn(overrides).filter((name) => !root.has(name))).toStrictEqual([]);
		expect(colorNamesIn(shell)).toStrictEqual(colorNamesIn(light));
	});

	it('varies color only -- type, spacing, shape and motion are declared once', () => {
		const forced = [':root[data-theme=\'dark\']', ':root[data-theme=\'light\']', '[data-shell]'].flatMap((selector) =>
			block(selector).keys().filter((name) => !name.startsWith('--color-')).toArray()
		);
		expect(forced).toStrictEqual([]);
	});
});

/*
 * `color-scheme` -- #438. It is what `light-dark()` reads to pick a half,
 * and what browser-rendered UI (scrollbars, the canvas outside the
 * document, default form-control chrome, spellcheck underlines) reads. It
 * is not a custom property, so `block()`'s regex never sees it and it needs
 * its own assertion.
 */
describe('color-scheme tracks the resolved theme, not just the system preference', () => {
	it('follows the system by default', () => {
		expect(colorScheme(':root')).toBe('light dark');
	});

	it('is dark when the manual override says dark', () => {
		expect(colorScheme(":root[data-theme='dark']")).toBe('dark');
	});

	it('is light when the manual override says light', () => {
		expect(colorScheme(":root[data-theme='light']")).toBe('light');
	});

	it('is dark in the shell, so it reads the dark half in both themes', () => {
		expect(colorScheme('[data-shell]')).toBe('dark');
	});
});

describe.each(themes)('%s', (_name, palette) => {
	it('uses neither pure white nor pure black', () => {
		const extremes = [...palette]
			.filter(([name]) => name.startsWith('--color-'))
			.map(([name, value]) => [name, toSrgb(parseOklch(value))] as const)
			.filter(([, rgb]) => rgb.every((c) => c === 1) || rgb.every((c) => c === 0))
			.map(([name]) => name);
		expect(extremes).toStrictEqual([]);
	});

	it.each(bodyTextRoles)('%s reads at 4.5:1 on every surface (SC 1.4.3)', (role) => {
		for (const ground of textGrounds) {
			const ratio = contrast(palette.get(role)!, palette.get(ground)!);
			expect(ratio, `${role} on ${ground}`).toBeGreaterThanOrEqual(4.5);
		}
	});

	it('--color-outline bounds a control at 3:1 on every surface (SC 1.4.11)', () => {
		for (const ground of textGrounds) {
			const ratio = contrast(palette.get('--color-outline')!, palette.get(ground)!);
			expect(ratio, `outline on ${ground}`).toBeGreaterThanOrEqual(3);
		}
	});

	it.each<[string, string]>([
		['--color-on-primary', '--color-primary'],
		['--color-on-primary', '--color-primary-hover'],
		['--color-on-error', '--color-error'],
		['--color-on-primary-container', '--color-primary-container'],
		['--color-warning', '--color-warning-container'],
		['--color-primary', '--color-warning-container'],
		['--color-primary-hover', '--color-warning-container'],
		['--color-error', '--color-error-container'],
		['--color-status', '--color-status-container'],
		...PERSON_HUES.map((hue) => [`--color-on-person-${hue}`, `--color-person-${hue}`] as [string, string])
	])('%s reads at 4.5:1 on %s', (text, fill) => {
		expect(contrast(palette.get(text)!, palette.get(fill)!)).toBeGreaterThanOrEqual(4.5);
	});

	it('never makes a floating drawer darker than the page it covers', () => {
		const drawer = palette.get('--color-raised-bright')!;
		const page = palette.get('--color-surface-bright')!;
		expect(luminance(drawer)).toBeGreaterThanOrEqual(luminance(page));
	});

	it('keeps a card visibly lifted off the page ground', () => {
		const card = palette.get('--color-surface-bright')!;
		const ground = palette.get('--color-surface')!;
		expect(luminance(card)).not.toBeCloseTo(luminance(ground), 3);
	});
});

/*
 * Telling Doulas apart (#4589). Each color deficiency is simulated with the
 * full-strength matrices of Machado, Oliveira and Fernandes (2009) on linear
 * sRGB, and two colors are compared by their distance in OKLab.
 */
const VISIONS: Record<string, [Rgb, Rgb, Rgb]> = {
	'full color vision': [
		[1, 0, 0],
		[0, 1, 0],
		[0, 0, 1]
	],
	protanopia: [
		[0.152286, 1.052583, -0.204868],
		[0.114503, 0.786281, 0.099216],
		[-0.003882, -0.048116, 1.051998]
	],
	deuteranopia: [
		[0.367322, 0.860646, -0.227968],
		[0.280085, 0.672501, 0.047413],
		[-0.01182, 0.04294, 0.968881]
	],
	tritanopia: [
		[1.255528, -0.076749, -0.178779],
		[-0.078411, 0.930809, 0.147602],
		[0.004733, 0.691367, 0.3039]
	]
};

function toOklab([r, g, b]: Rgb): Rgb {
	const long = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const medium = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const short = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short,
		1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short,
		0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short
	];
}

function seenAs(value: string, vision: [Rgb, Rgb, Rgb]): Rgb {
	const linear = toLinear(value);
	return toOklab(
		vision.map((row) => Math.min(1, Math.max(0, row[0] * linear[0] + row[1] * linear[1] + row[2] * linear[2]))) as Rgb
	);
}

describe.each([
	['light', light],
	['dark', dark]
] as const)('%s: a Doula is told from another by color', (_name, palette) => {
	const automatic: readonly string[] = AUTOMATIC_HUES;
	// The five an id gives are close tints of one lightness, and stay as they were.
	const pairs = PERSON_HUES.flatMap((a, index) => PERSON_HUES.slice(index + 1).map((b) => [a, b] as const)).filter(
		([a, b]) => !(automatic.includes(a) && automatic.includes(b))
	);

	it.each(Object.entries(VISIONS))('with %s, for every pair with a color that is only picked', (_vision, matrix) => {
		const close = pairs
			.map(([a, b]) => {
				const [first, second] = [a, b].map((hue) => seenAs(palette.get(`--color-person-${hue}`)!, matrix)) as [Rgb, Rgb];
				return { pair: `${a} and ${b}`, distance: Math.hypot(first[0] - second[0], first[1] - second[1], first[2] - second[2]) };
			})
			.filter(({ distance }) => distance < 0.06);
		expect(close).toEqual([]);
	});

	it.each(PERSON_HUES)('and a small mark in %s has an edge at 3:1 on the page (SC 1.4.11)', (hue) => {
		const edge = palette.get(hueEdge(hue).slice('var('.length, -1))!;
		for (const ground of ['--color-surface-bright', '--color-surface', '--color-surface-container']) {
			const ratio = contrast(edge, palette.get(ground)!);
			expect(ratio, `${hue} on ${ground}`).toBeGreaterThanOrEqual(3);
		}
	});
});

describe.each(themes.filter(([name]) => name !== 'light'))('%s: the one mulberry reads as mulberry', (_name, palette) => {
	it('keeps enough chroma that the primary is not read as the secondary gray', () => {
		expect(parseOklch(palette.get('--color-primary')!).c).toBeGreaterThanOrEqual(0.09);
		expect(parseOklch(palette.get('--color-primary-hover')!).c).toBeGreaterThanOrEqual(0.05);
	});

	it('stays apart from secondary text in chroma', () => {
		const blue = parseOklch(palette.get('--color-primary')!);
		const gray = parseOklch(palette.get('--color-on-surface-variant')!);
		expect(blue.c - gray.c).toBeGreaterThanOrEqual(0.06);
	});
});

/*
 * The web app manifest -- #1486.
 *
 * A manifest is JSON, read by the browser before any stylesheet, so it
 * can reach no custom property and can carry no comment. Its two colors
 * are also the one place the repo holds sRGB hex, because the manifest
 * format's support for other color syntaxes is not dependable. So this is
 * where the tokens they come from are named: `theme_color` is
 * `--color-primary` and `background_color` is `--color-surface`, the
 * light theme's values, since a manifest has one value for the two
 * themes. Change a token and this fails until the manifest follows.
 */
function toHex(value: string): string {
	const channels = toSrgb(parseOklch(value)).map((channel) =>
		Math.round(channel * 255)
			.toString(16)
			.padStart(2, '0')
	);
	return `#${channels.join('')}`;
}

describe('the manifest colors are the sRGB equivalents of two tokens', () => {
	const manifest = JSON.parse(
		readFileSync(new URL('../../../static/manifest.webmanifest', import.meta.url), 'utf8')
	) as { theme_color: string; background_color: string };

	it('theme_color is --color-primary', () => {
		expect(manifest.theme_color).toBe(toHex(light.get('--color-primary')!));
	});

	it('background_color is --color-surface', () => {
		expect(manifest.background_color).toBe(toHex(light.get('--color-surface')!));
	});
});

/*
 * The fluid scale -- #531, written in #540.
 *
 * Every type size and every spacing step is a `clamp()` that climbs the
 * ramp. The floor is the design decision (for type, itself one 16px floor
 * and one ratio, held below); everything else is arithmetic, so this
 * re-derives it. A literal edited by
 * hand in `tokens.css` -- a ceiling nudged, a slope rounded, a step left
 * static when the rest moved -- fails here rather than shipping.
 *
 * `rem` on both ends of the clamp is deliberate: a person's own font-size
 * setting still moves the floor and the ceiling (WCAG 1.4.4). The growth
 * term is the one part that is not font-relative, because it is a share of
 * available space.
 */

function rem(value: string): number {
	const match = /^(-?[\d.]+)rem$/.exec(value);
	if (!match) throw new Error(`Not a plain rem length: ${value}`);
	return Number(match[1]);
}

const rampMin = rem(light.get('--ramp-min')!);
const rampMax = rem(light.get('--ramp-max')!);

type FluidStep = { floor: number; intercept: number; coefficient: number; ceiling: number };

function parseFluidStep(name: string): FluidStep {
	const value = light.get(name);
	if (value === undefined) throw new Error(`No such token: ${name}`);
	const match = /^clamp\((-?[\d.]+)rem, (-?[\d.]+)rem \+ (-?[\d.]+)cqi, (-?[\d.]+)rem\)$/.exec(
		value
	);
	if (!match) throw new Error(`${name} is not a fluid step on the ramp: ${value}`);
	const [, floor, intercept, coefficient, ceiling] = match;
	return {
		floor: Number(floor),
		intercept: Number(intercept),
		coefficient: Number(coefficient),
		ceiling: Number(ceiling)
	};
}

// Every token the scale covers, with the growth factor its scale was given.
const typeSteps = [
	'--text-display-size',
	'--text-heading-lg-size',
	'--text-heading-size',
	'--text-subheading-size',
	'--text-body-size',
	'--text-body-sm-size',
	'--text-label-size',
	'--text-meta-size'
];
const spacingSteps = [
	'--space-1',
	'--space-2',
	'--space-3',
	'--space-4',
	'--space-5',
	'--space-6',
	'--space-7',
	'--space-8',
	'--space-10',
	'--space-12'
];

const TYPE_GROWTH = 1.2;
const SPACING_GROWTH = 1.5;

/* The type floors -- ADR-0060, positions 4 and 5. Nothing is under 16px,
   so every step from `body` down sits on one floor, and each step above
   `body` is one ratio up from the step below. Two numbers, as
   TYPE_GROWTH is one: a floor nudged by hand, or rounded (`2.44rem` for
   `display`), fails here. */
const TYPE_FLOOR = 1;
const TYPE_RATIO = 1.25;
const stepsAtTheFloor = [
	'--text-meta-size',
	'--text-label-size',
	'--text-body-sm-size',
	'--text-body-size'
];
// Smallest first, so each one's floor is the ratio times the one before it.
const stepsAboveBody = [
	'--text-body-size',
	'--text-subheading-size',
	'--text-heading-size',
	'--text-heading-lg-size',
	'--text-display-size'
];

const fluidSteps = [
	...typeSteps.map((name) => [name, TYPE_GROWTH] as const),
	...spacingSteps.map((name) => [name, SPACING_GROWTH] as const)
];

describe('the ramp is declared once', () => {
	it('runs 320px to 1920px, and both ends are font-relative', () => {
		expect(rampMin).toBe(20);
		expect(rampMax).toBe(120);
	});

	it('writes those two numbers nowhere else -- every step derives from them', () => {
		/* A step that spelled out 320 or 1920 would be a second copy of the
		   ramp, and the two copies would drift the first time one moved. */
		const offenders = fluidSteps
			.map(([name]) => [name, light.get(name)!] as const)
			.filter(([, value]) => /\b(320|1920|20rem|120rem)\b/.test(value))
			.map(([name]) => name);
		expect(offenders).toStrictEqual([]);
	});
});

describe('the type scale is one ratio from a 16px floor', () => {
	it('covers every type step, below body or above it', () => {
		expect(new Set([...stepsAtTheFloor, ...stepsAboveBody])).toStrictEqual(new Set(typeSteps));
	});

	it.each(stepsAtTheFloor)('%s has a floor of 1rem, so nothing is under 16px', (name) => {
		expect(parseFluidStep(name).floor).toBe(TYPE_FLOOR);
	});

	it.each(stepsAboveBody.slice(1).map((name, index) => [name, defined(stepsAboveBody[index])] as const))(
		'%s has a floor 1.25 times %s',
		(name, below) => {
			expect(parseFluidStep(name).floor, `${name} floor`).toBeCloseTo(
				parseFluidStep(below).floor * TYPE_RATIO,
				6
			);
		}
	);
});

describe('every size and every space is a fluid step', () => {
	it('leaves no --text-*-size or --space-* static', () => {
		const covered = new Set(fluidSteps.map(([name]) => name));
		const uncovered = [...light]
			.filter(([name]) => /^--text-[\w-]+-size$/.test(name) || /^--space-\d+$/.test(name))
			.filter(([name]) => !covered.has(name))
			.map(([name]) => name);
		expect(uncovered).toStrictEqual([]);
	});

	it.each(fluidSteps)('%s climbs the ramp from its floor at the scale growth factor', (name, growth) => {
		const { floor, intercept, coefficient, ceiling } = parseFluidStep(name);

		// The ceiling is the floor times the growth factor, and nothing else.
		expect(ceiling, `${name} ceiling`).toBeCloseTo(floor * growth, 6);

		/* 100cqi is the container's inline size, so the preferred term is
		   `intercept + slope x 100cqi` with slope = (ceiling - floor) / span.
		   The span is 100rem, which makes the cqi coefficient exactly the
		   distance the step travels. */
		const span = rampMax - rampMin;
		const slope = (ceiling - floor) / span;
		expect(coefficient, `${name} growth term`).toBeCloseTo(slope * 100, 6);
		expect(intercept, `${name} intercept`).toBeCloseTo(floor - slope * rampMin, 6);
	});

	/* The 2.5x ceiling, and what it does and does not prove -- #545.
	 *
	 * WCAG 1.4.4 asks that text be *able* to reach 200%, not that the
	 * browser's 200% setting render it: "It is not required to achieve 200%
	 * text enlargement while remaining inside a specific breakpoint ... but
	 * it should still be possible to get 200% text enlargement in some way"
	 * (Understanding SC 1.4.4, Intent). Barvian's 2.5x rule is derived from
	 * the far end of the range: browsers zoom to 500%, deep zoom narrows the
	 * container below --ramp-min so every step sits on its `rem` floor, and
	 * reaching twice a value that may be as large as the ceiling therefore
	 * needs a zoom of 2 x the growth factor. 2 x 2.5 = 5.
	 *
	 * So this guard proves 200% is *reachable*. It is not a claim about the
	 * 200% setting, where a fluid step renders 1.6x to 2.0x -- and no growth
	 * factor above 1 changes that, because the `cqi` term is an absolute
	 * share of a container zoom does not widen. `zoom.svelte.spec.ts`
	 * asserts the reachability itself in a browser; this is its cheap
	 * arithmetic companion, and the one that catches a hand-edited literal.
	 *
	 * The bound covers spacing as well as type, but 1.4.4 is about text:
	 * spacing is held to the same ratio as this repo's own consistency rule,
	 * so a step and the room around it stay in proportion under zoom. */
	it.each(fluidSteps)('%s keeps its ceiling within 2.5x its floor, so 200% stays reachable', (name) => {
		const { floor, ceiling } = parseFluidStep(name);
		expect(ceiling / floor).toBeLessThanOrEqual(2.5);
	});
});
