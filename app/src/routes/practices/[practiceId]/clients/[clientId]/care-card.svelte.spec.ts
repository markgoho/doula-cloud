import '#lib/styles/app.css';
import { page } from 'vitest/browser';
import { afterEach, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { defined } from '#testing/defined.js';
import CareCard from './CareCard.svelte';

const fillOf = (element: Element) => getComputedStyle(element).backgroundColor;

afterEach(() => {
	document.documentElement.style.removeProperty('color-scheme');
});

describe('CareCard', () => {
	it.each(['light', 'dark'])('keeps its doors and its tile apart from the card when it is hovered, in %s', async (scheme) => {
		document.documentElement.style.colorScheme = scheme;
		const { container } = await render(CareCard, {
			title: 'Postpartum',
			href: '#care',
			line: 'Since Dec 14',
			icon: 'hand-heart',
			facts: [{ label: 'Doula', value: 'Test Doula', icon: 'hand-heart' }],
			doors: [
				{ label: 'Messages', href: '#messages', icon: 'chat-circle' },
				{ label: 'Care Plan', href: '#care-plan', icon: 'notebook' }
			]
		});
		const card = defined(container.querySelector('.card'));
		const tile = defined(container.querySelector('.tile'));
		const door = page.getByRole('link', { name: 'Messages, Postpartum' }).element();
		const atRest = getComputedStyle(card).boxShadow;

		await page.getByRole('link', { name: 'Postpartum', exact: true }).hover();

		expect(getComputedStyle(card).boxShadow).not.toBe(atRest);
		expect(fillOf(door)).not.toBe(fillOf(card));
		expect(fillOf(tile)).not.toBe(fillOf(card));
	});
});
