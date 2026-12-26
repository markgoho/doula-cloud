import { afterEach, describe, expect, it } from 'vitest';
import { SIGNUP_URL } from './product.js';
import { carryUtmTags, utmLinksScript, utmLinksScriptElement } from './utmLinks.js';

const ARRIVED = '?utm_source=google&utm_medium=cpc&utm_campaign=launch&utm_content=ad-1&gclid=x';
const TAGS = 'utm_source=google&utm_medium=cpc&utm_campaign=launch&utm_content=ad-1';

function linkTo(href: string): HTMLAnchorElement {
	const link = document.createElement('a');
	link.setAttribute('href', href);
	document.body.append(link);
	return link;
}

const observers: (MutationObserver | undefined)[] = [];

function arrive(search: string): void {
	observers.push(carryUtmTags(search, SIGNUP_URL));
}

afterEach(() => {
	for (const observer of observers) observer?.disconnect();
	observers.length = 0;
	document.body.replaceChildren();
});

describe('carryUtmTags', () => {
	it('adds the four campaign tags, and no other parameter, to an internal link', () => {
		const link = linkTo('/pricing');
		arrive(ARRIVED);
		expect(link.getAttribute('href')).toBe(`${location.origin}/pricing?${TAGS}`);
	});

	it('adds them to the signup link, ahead of any fragment', () => {
		const signup = linkTo(SIGNUP_URL);
		const section = linkTo('/pricing#refunds');
		arrive(ARRIVED);
		expect(signup.getAttribute('href')).toBe(`${SIGNUP_URL}?${TAGS}`);
		expect(section.getAttribute('href')).toBe(`${location.origin}/pricing?${TAGS}#refunds`);
	});

	it('leaves a tag the link already carries', () => {
		const link = linkTo('/pricing?utm_source=page');
		arrive('?utm_source=google&utm_medium=cpc');
		expect(link.getAttribute('href')).toBe(`${location.origin}/pricing?utm_source=page&utm_medium=cpc`);
	});

	it.each([
		'https://stripe.com/pricing',
		'mailto:hello@doula.cloud',
		'https://app.doula.cloud/login',
		'#refunds'
	])('leaves %s alone', (href) => {
		const link = linkTo(href);
		arrive(ARRIVED);
		expect(link.getAttribute('href')).toBe(href);
	});

	it.each(['', '?gclid=x', '?utm_source='])('changes nothing when the address is "%s"', (search) => {
		const link = linkTo('/pricing');
		arrive(search);
		expect(link.getAttribute('href')).toBe('/pricing');
	});

	it('tags a link written back, or added, after it ran', async () => {
		const link = linkTo('/pricing');
		arrive('?utm_source=google');
		link.setAttribute('href', '/pricing');
		const added = linkTo('/support');
		await expect.poll(() => link.getAttribute('href')).toBe(`${location.origin}/pricing?utm_source=google`);
		await expect.poll(() => added.getAttribute('href')).toBe(`${location.origin}/support?utm_source=google`);
	});

	it('ships as an inline script that runs on its own', () => {
		expect(utmLinksScript).toContain(`(location.search, "${SIGNUP_URL}");`);
		expect(utmLinksScriptElement).toBe(`<script>${utmLinksScript}</script>`);
		const link = linkTo('/pricing');
		const script = document.createElement('script');
		script.textContent = utmLinksScript.replace('(location.search', "('?utm_source=google'");
		document.body.append(script);
		expect(link.getAttribute('href')).toBe(`${location.origin}/pricing?utm_source=google`);
	});
});
