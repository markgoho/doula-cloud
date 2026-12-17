const ESTIMATED_CHARACTER_WIDTH = 9;

const drawing: { surface?: CanvasRenderingContext2D; isTried: boolean } = { isTried: false };
const measured = new Map<string, number>();

function surfaceOf(): CanvasRenderingContext2D | undefined {
	if (typeof document !== 'undefined' && !drawing.isTried) {
		drawing.isTried = true;
		drawing.surface = document.createElement('canvas').getContext('2d')!;
	}
	return drawing.surface;
}

export function textWidth(text: string, font: string): number {
	const surface = font === '' ? undefined : surfaceOf();
	if (!surface) return text.length * ESTIMATED_CHARACTER_WIDTH;
	const key = `${font}|${text}`;
	const known = measured.get(key);
	if (known !== undefined) return known;
	surface.font = font;
	const { width } = surface.measureText(text);
	measured.set(key, width);
	return width;
}

export function forgetMeasured(): void {
	measured.clear();
}

export function fitLabel(candidates: readonly string[], room: number, font: string): string {
	return candidates.find((candidate) => textWidth(candidate, font) <= room) ?? '';
}

const firstOf = (name: string): string => name.trim().split(/\s+/, 1)[0]!;

export function nameCandidates(name: string, repeatedFirstNames: ReadonlySet<string>): string[] {
	const first = firstOf(name);
	const last = name.trim().split(/\s+/).at(-1)!;
	if (last === first) return [name];
	return [name, repeatedFirstNames.has(first) ? `${first} ${last[0]}.` : first];
}

export function repeatedFirstNames(names: readonly string[]): Set<string> {
	const seen = new Set<string>();
	const repeated = new Set<string>();
	const unique = new Set(names);
	for (const name of unique) {
		const first = firstOf(name);
		if (seen.has(first)) repeated.add(first);
		seen.add(first);
	}
	return repeated;
}

export function fontOf(element: Element): string {
	const style = getComputedStyle(element);
	return `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
}
