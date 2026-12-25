// The part of the window a picture shows.
import type { Shot } from '../../../site/src/lib/help/shots';

const CROP_PADDING = 16;

export interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
Around everything in `boxes`, on whole pixels, inside the window.
*/
export function frameAround(
	boxes: readonly Box[],
	{ width, height }: { width: number; height: number },
	crop: Pick<NonNullable<Shot['crop']>, 'padding' | 'height'>
): Box {
	const padding = crop.padding ?? CROP_PADDING;
	const lefts = boxes.map((box) => box.x);
	const tops = boxes.map((box) => box.y);
	const rights = boxes.map((box) => box.x + box.width);
	const bottoms = boxes.map((box) => box.y + box.height);
	const left = Math.max(0, Math.floor(Math.min(...lefts) - padding));
	const top = Math.max(0, Math.floor(Math.min(...tops) - padding));
	const right = Math.min(width, Math.ceil(Math.max(...rights) + padding));
	const lowest = Math.ceil(Math.max(...bottoms) + padding);
	const bottom = Math.min(height, lowest, top + (crop.height ?? Infinity));
	if (right <= left || bottom <= top) throw new Error('the crop is outside the window. Set a taller height, or none.');
	return { x: left, y: top, width: right - left, height: bottom - top };
}
