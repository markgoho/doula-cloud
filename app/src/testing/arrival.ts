const held: { arrived?: () => void } = {};

/**
`afterNavigate` as a spec replaces it: keeps the page's callback for `arrive`.
*/
export function afterNavigate(callback: () => void): void {
	held.arrived = callback;
}

/**
A navigation that lands on the page already drawn.
*/
export function arrive(): void {
	held.arrived?.();
}
