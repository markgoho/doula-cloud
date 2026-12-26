/*
 * The layouts a route ships inside, for the continuum check and the drag
 * surface (#1553): what a layout draws, the bar and the Feedback drawer, takes
 * room beside the page, and a page mounted alone never shows it.
 */
import type { Component, Snippet } from 'svelte';
import { routePath as pathOf } from '#lib/bffRoute.js';
import { jsonResponse } from '#lib/testResponse.js';
import LayoutChain from './LayoutChain.svelte';
import { bindPage, practiceSession, type RouteFixture } from './routeFixture.js';

export interface LayoutModule {
	default: Component<{ children: Snippet }>;
}

/**
The layouts left out, each with the reason. The route check fails on a name
here that is no longer a layout.
*/
export const NOT_RENDERED: Readonly<Record<string, string>> = {
	'': 'The root layout draws nothing: it starts the service worker and follows navigation, and neither exists here.',
	'style-guide': "The component check's own ground.",
	'(signed-out)/signup': 'Draws nothing: it sets who is signed in from its load, over what a fixture put in the draft.',
	'practices/[practiceId]/clients/new': 'Draws nothing: it starts the intake draft, over what a fixture put in it.',
	'practices/[practiceId]/clients/[clientId]/details':
		'Draws nothing around a page: it reads the record and the template before any page, and each fixture sets both.',
	'practices/[practiceId]/on-call/cannot-be-reached': 'Draws nothing: it starts the draft, over what a fixture put in it.'
};

/**
`./practices/+layout.svelte` -> `practices`, and the root's -> the empty string.
*/
export function toLayoutPath(modulePath: string): string {
	return modulePath.replace(/^(\.\.?\/)+/, '').replace(/\/?\+layout\.svelte$/, '');
}

function layoutsAround(modules: Readonly<Record<string, LayoutModule>>, routePath: string): LayoutModule['default'][] {
	return Object.entries(modules)
		.map(([modulePath, module]) => ({ path: toLayoutPath(modulePath), layout: module.default }))
		.filter(({ path }) => `${routePath}/`.startsWith(`${path}/`))
		.filter(({ path }) => !Object.hasOwn(NOT_RENDERED, path))
		.toSorted((a, b) => a.path.length - b.path.length)
		.map(({ layout }) => layout);
}

// Two Practices, so the bar draws its switcher, and each name at its longest.
const whoIAm = {
	staffId: 'staff-1',
	name: 'Marguerite Ashworth-Delacroix-Whitfield',
	firstName: 'Marguerite',
	lastName: 'Ashworth-Delacroix-Whitfield',
	email: 'marguerite.ashworth-delacroix-whitfield@highland-midwifery-group.example.org'
};
const roles = ['owner', 'admin', 'doula'];
const practiceName = 'Highland Midwifery and Riverside Doula Collective of the Finger Lakes';

/**
What a layout asks for itself, which no page's fixture knows about.
*/
function answerShell(routePath: string, practiceId: string | undefined, path: string): Response | undefined {
	if (
		routePath.startsWith('(person)') &&
		path === pathOf('GET /api/practices/{practiceId}/session', { practiceId: 'practice-1' })
	) {
		return jsonResponse({ ...practiceSession(roles).session, practiceName });
	}
	if (routePath.startsWith('practices')) {
		// The device's own copy is saved behind the screen, and draws nothing.
		if (path.includes('/device-copy')) return jsonResponse('not here', 503);
		if (path === pathOf('GET /api/staff/session', {})) {
			return jsonResponse({
				...whoIAm,
				memberships: [practiceId ?? 'practice-1', 'practice-2'].map((id) => ({
					practiceId: id,
					practiceName,
					roles,
					employmentType: 'employee'
				}))
			});
		}
	}
	if (path === pathOf('GET /api/portal/session', {}) && routePath.startsWith('portal/(authenticated)')) {
		return jsonResponse({ signInAddress: whoIAm.email });
	}
	return undefined;
}

function shellData(routePath: string): Record<string, unknown> {
	if (routePath.startsWith('practices')) return practiceSession(roles);
	if (routePath.startsWith('portal/(authenticated)')) {
		return {
			practiceName,
			clientName: 'Anne-Marie Ochieng-Whitfield',
			createdAt: '2026-03-12T20:00:00Z',
			practiceTimezone: 'America/New_York',
			offersBirthPlan: true
		};
	}
	return {};
}

/**
The same screen inside its layouts, with their own reads answered. Both halves
of the check mount what this returns.
*/
export function inLayouts(
	modules: Readonly<Record<string, LayoutModule>>,
	routePath: string,
	fixture: RouteFixture
): RouteFixture {
	const layouts = layoutsAround(modules, routePath);
	if (layouts.length === 0) return fixture;
	return {
		...fixture,
		routeId: `/${routePath}`,
		component: bindPage(LayoutChain, { layouts, page: fixture.component }),
		pageData: { ...shellData(routePath), ...fixture.pageData },
		respond(path) {
			const answered = answerShell(routePath, fixture.params.practiceId, path) ?? fixture.respond?.(path);
			if (!answered) throw new Error(`${fixture.name} declares no respond(), so nothing can answer ${path}.`);
			return answered;
		}
	};
}
