// PROTOTYPE (#3937, #3940)
export interface Step {
	name: string;
	who: string;
	caption: string;
}

/**
The screen named after `screen=` in the address, counted from 1, so a screenshot is one link.
*/
export function startStep(steps: readonly Step[]): number {
	const asked = Number(/[&?]screen=(\d+)/.exec(location.hash)?.[1] ?? 1) - 1;
	return Math.min(Math.max(asked, 0), steps.length - 1);
}
