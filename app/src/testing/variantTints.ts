import { defined } from './defined.js';

export type Rgb = [number, number, number];
export type Theme = 'light' | 'dark';

export const themes: readonly Theme[] = ['light', 'dark'];

// The real, browser-resolved sRGB of any CSS color syntax getComputedStyle hands back.
export function pixelOf(cssColor: string): Rgb {
	const canvas = document.createElement('canvas');
	canvas.width = 1;
	canvas.height = 1;
	const context = canvas.getContext('2d')!;
	context.fillStyle = cssColor;
	context.fillRect(0, 0, 1, 1);
	const { data } = context.getImageData(0, 0, 1, 1);
	return [defined(data[0]), defined(data[1]), defined(data[2])];
}

// A gray pixel has no hue, so this returns NaN rather than an arbitrary 0.
function hueOf([r, g, b]: Rgb): number {
	const rn = r / 255;
	const gn = g / 255;
	const bn = b / 255;
	const max = Math.max(rn, gn, bn);
	const min = Math.min(rn, gn, bn);
	const delta = max - min;
	if (delta === 0) return NaN;

	let raw: number;
	if (max === rn) raw = ((gn - bn) / delta) % 6;
	else if (max === gn) raw = (bn - rn) / delta + 2;
	else raw = (rn - gn) / delta + 4;

	const degrees = raw * 60;
	return degrees < 0 ? degrees + 360 : degrees;
}

function circularHueDistance(a: number, b: number): number {
	const diff = Math.abs(a - b) % 360;
	return Math.min(diff, 360 - diff);
}

function pairwiseHueGaps(hues: Map<string, number>) {
	const entries = [...hues];
	const gaps: { a: string; b: string; gap: number }[] = [];
	for (let index = 0; index < entries.length; index++) {
		for (let other = index + 1; other < entries.length; other++) {
			const [a, hueA] = defined(entries[index]);
			const [b, hueB] = defined(entries[other]);
			gaps.push({ a, b, gap: circularHueDistance(hueA, hueB) });
		}
	}
	return gaps;
}

// WCAG 2.x relative luminance and contrast ratio, defined on gamma-encoded sRGB.
function linear(channel: number): number {
	const encoded = channel / 255;
	return encoded <= 0.04045 ? encoded / 12.92 : ((encoded + 0.055) / 1.055) ** 2.4;
}

function luminance([r, g, b]: Rgb): number {
	return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrast(a: Rgb, b: Rgb): number {
	const high = Math.max(luminance(a), luminance(b));
	const low = Math.min(luminance(a), luminance(b));
	return (high + 0.05) / (low + 0.05);
}

export async function withTheme<T>(theme: Theme, run: () => Promise<T>): Promise<T> {
	if (theme === 'dark') document.documentElement.dataset.theme = 'dark';
	try {
		return await run();
	} finally {
		delete document.documentElement.dataset.theme;
	}
}

// #434: every variant's background tint has a real hue, and every pair sits at least 15 degrees apart.
export async function measureTintHues<V extends string>(
	theme: Theme,
	variants: readonly V[],
	backgroundOf: (variant: V) => Promise<string>
) {
	const hues = await withTheme(theme, async () => {
		const result = new Map<string, number>();
		for (const variant of variants) {
			const background = await backgroundOf(variant);
			result.set(variant, hueOf(pixelOf(background)));
		}
		return result;
	});

	return {
		grayVariants: [...hues].filter(([, hue]) => Number.isNaN(hue)).map(([name]) => name),
		tooClose: pairwiseHueGaps(hues)
			.filter(({ gap }) => !(gap >= 15))
			.map(({ a, b, gap }) => `${a} vs ${b}: ${gap}`)
	};
}
