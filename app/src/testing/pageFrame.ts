import { expect } from 'vitest';

/**
A Template draws one page frame, `max` wide inside the page gutters, and no chrome of its own.
*/
export function expectPageFrame(container: Element, max: string): void {
	expect(container.querySelector('center-l')).toHaveAttribute('max', max);
	expect(container.querySelector('center-l')).toHaveAttribute('gutters', 'var(--page-gutter)');
	expect(container.querySelector('nav')).toBeNull();
	expect(container.querySelector('header')).toBeNull();
}
