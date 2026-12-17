/*
 * `clients/new` is not a page any more (#466): this is the door to the
 * add form (ADR-0017, #3618). The overview, the Clients list and two
 * settings screens link here (#1609). It sends the reader to the form,
 * and the screen that opened intake (`from`) rides along in the query
 * string so it still decides where Back goes.
 *
 * ## Why the draft is cleared here
 *
 * This URL is the door, and nothing else is. A reader reaches it to
 * start a new Client rather than in the middle of one -- every question
 * has its own URL, and walking back through the sequence never passes
 * through this one.
 *
 * Without this, the second Client of the day was the first one again:
 * the draft is mirrored to sessionStorage, so adding Anne after Sarah
 * reopened Sarah's half-typed record.
 *
 * ## Why a Consultation Request's values are not read here
 *
 * What the request hands over is a Client's name, email and phone, in
 * module memory (`#lib/intakeHandoff.ts`, #1829) and not the URL. The
 * layout takes them as the form mounts, not this load: SvelteKit runs a
 * load to preload a link the pointer rests on, before the click that
 * hands the values over.
 */
import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { intakeDraft } from '#lib/intakeDraft.svelte.js';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params, url }) => {
	intakeDraft.scope = params.practiceId;
	intakeDraft.clear();
	redirect(
		307,
		`${resolve('/practices/[practiceId]/clients/new/name', { practiceId: params.practiceId })}${url.search}`
	);
};
