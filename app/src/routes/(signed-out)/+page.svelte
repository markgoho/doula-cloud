<script lang="ts">
	/*
	 * The wayfinding root, `/` (#357), now inside the signed-out route
	 * group so that it carries a shell (#678).
	 *
	 * #484 asked either that `/` render inside a shell or that the reason
	 * it does not be recorded; #357 built what `/` shows and never touched
	 * chrome, so `/` rendered with no skip link, no `<main>` landmark and
	 * no bar. Three of its four states -- the signed-out landing, the
	 * Staff picker, the portal picker -- are pages a
	 * person lands on and reads; only the single-destination redirect is
	 * gone before anyone sees it. A page a person reads gets the same
	 * chrome as every other, so the decision is: `/` carries a shell.
	 *
	 * It is the `(signed-out)` group's shell rather than a group of its
	 * own. That group is already the reduced bar's home, and already holds
	 * the one screen there that needs a session -- `/no-practice` (#745),
	 * whose session belongs to no Practice to put a name to. Every state
	 * of `/` is that same case: at first paint the app does not yet know
	 * which population is reading, and in the two picker states it knows
	 * the population but no Practice or Engagement has been chosen. The
	 * reduced bar is the only bar that is true in all three.
	 *
	 * Deliberately NOT swapped to `StaffTopBar`/`PortalTopBar` once
	 * `data.type` resolves: each needs its own population's sign-out
	 * handler and its own second render, and in every state that offers a
	 * destination each destination is one click away and lands in a fully
	 * dressed shell that already carries sign-out.
	 *
	 * One state offers no destination: a Portal Account with no
	 * Engagement at all. #1116 settled what that screen shows, which is
	 * the part the bar could not answer: the state names itself
	 * (NO_CARE_HEADING), the paragraph beneath it gives what to do about
	 * each of the two things that produce it, and the screen carries its
	 * own `SignOutButton` -- so the release the reduced bar withholds is
	 * on the page that says the session leads nowhere. The bar itself is
	 * unchanged, and the reasoning above still holds for the other three
	 * states.
	 *
	 * The template is `EntryPage`, whose own doc comment already names
	 * "a 'choose a Practice' or 'choose an Engagement' picker" as content
	 * it serves. It supplies the gutters and the column ADR-0018 keeps out
	 * of the layout, which is what gives this screen a readable measure at
	 * every width rather than text flush to both edges.
	 *
	 * The signed-out state's heading used to be `DoulaCloud`. With the
	 * bar above it now carrying the brand lockup, an `<h1>` repeating it
	 * says nothing about the page; per ADR-0021 the heading names what
	 * the page is for instead. `EntryPage` writes the tab title from the
	 * same string, so the tab now names the page too rather than the
	 * `Home` this route used to pass `PageTitle` directly.
	 *
	 * The signed-out state is the one that left `EntryPage` (#1645): it is
	 * the `LandingPage` Template now, two panels -- a greeting and three
	 * doors. The heading is unchanged. The greeting is read from the
	 * device clock once, as a plain constant, before the first paint: not
	 * in `onMount`, not `$derived`, and not on a timer, so the page never
	 * paints one greeting and swaps to another, and nothing moves on it
	 * that the reader did not cause.
	 */
	import { PORTAL_DOOR_LINE } from '#lib/portalDoor.js';
	import { goto, refreshAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { apiFetch } from '#lib/api.js';
	import { unregisterPushSubscription } from '#lib/pushRegistration.js';
	import { signOutOfSession, type SignOutOutcome } from '#lib/signOut.js';
	import DoorLink from '#lib/components/atoms/DoorLink.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import PracticeChooser from '#lib/components/molecules/PracticeChooser.svelte';
	import SignOutButton from '#lib/components/molecules/SignOutButton.svelte';
	import EntryPage from '#lib/components/templates/EntryPage.svelte';
	import LandingPage from '#lib/components/templates/LandingPage.svelte';
	import { greetingFor } from '#lib/greeting.js';
	import { readLastDoor, rememberDoor } from '#lib/lastDoor.js';
	import {
		CARE_HEADING,
		NO_CARE_HEADING,
		NO_CARE_MESSAGE,
		NO_CARE_WRONG_ADDRESS_MESSAGE,
		engagementLabel,
		engagementStatusLabel
	} from '#lib/clientRegister.js';
	import type { RootLanding } from './+page.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const HEADINGS: Record<RootLanding['type'], string> = {
		'signed-out': 'Sign in',
		'staff-picker': 'Choose a Practice',
		'portal-picker': CARE_HEADING
	};

	// The portal picker splits in two (#1116): a list of care, and the
	// state of having none. EntryPage writes the tab title from this same
	// string, so the tab names the state too rather than promising a list
	// that is not there.
	const hasNoCare = $derived(data.type === 'portal-picker' && data.engagements.length === 0);
	const title = $derived(hasNoCare ? NO_CARE_HEADING : HEADINGS[data.type]);

	const greeting = greetingFor();
	// Read once, before the first paint, like the greeting: the doors never
	// swap places after the page has drawn.
	const lastDoor = readLastDoor();

	const staffDoor = {
		name: 'staff',
		href: resolve('/(signed-out)/login'),
		label: 'Staff sign in',
		description: 'For doulas, practice owners, and office staff.'
	} as const;
	const clientDoor = {
		name: 'client',
		href: resolve('/portal/(signed-out)/login'),
		label: 'Client sign in',
		description: PORTAL_DOOR_LINE
	} as const;

	/*
	 * The door out of a session that leads nowhere (#1116). Not extracted
	 * alongside `/no-practice`'s own handler, which is the only other
	 * scope-less sign-out: the two differ in where they land -- a Client
	 * sent to the Staff login would be shown a door that is not hers
	 * (#153) -- and in whether the screen has to invalidate anything.
	 * `/no-practice` does not, because it re-probes `/api/staff/session`
	 * in its own `onMount` and sends a 401 to the login screen, so a Back
	 * to it re-asks the question rather than redrawing a cached answer.
	 * `/` answers that question in a `load` instead, which is why this one
	 * has to say so explicitly below.
	 */
	async function handleSignOut(): Promise<SignOutOutcome> {
		const outcome = await signOutOfSession({
			// No Engagement, so no Engagement-scoped push subscription to
			// unregister -- the state this screen reports is exactly the
			// absence of that scope.
			unsubscribeURL: undefined,
			// apiFetch, not apiFetchWithSession: an end-session request that
			// has already cleared the cookie must not read as an expired
			// session and navigate on its own, since a failed sign-out is
			// reported in place.
			fetcher: apiFetch,
			unregisterPush: unregisterPushSubscription
		});
		if (outcome.ok) {
			// `+page.ts`'s own load resolved this session; signing out changes
			// nothing SvelteKit tracks, so without this a Back to `/` would
			// redraw the still-signed-in answer it cached.
			await refreshAll();
			await goto(resolve('/portal/(signed-out)/login'));
		}
		return outcome;
	}
</script>

{#snippet doors()}
	<!--
		The two sign-in doors carry equal weight: most people who reach `/`
		already have an account (ADR-0044), and a Client is as much this
		page's reader as a Staff member. Setting up a Practice is the one
		act for someone new, so it is a line under them, not a third door.
	-->
	<stack-l space="var(--space-6)">
		<grid-l min="var(--door-min)" space="var(--space-4)">
			{#each lastDoor === 'client' ? [clientDoor, staffDoor] : [staffDoor, clientDoor] as door (door.name)}
				<DoorLink
					href={door.href}
					label={door.label}
					description={door.description}
					onClick={() => rememberDoor(door.name)}
				/>
			{/each}
		</grid-l>
		<!-- ADR-0042: signup grants three Credits with no card, one per Engagement. -->
		<p class="new-here">
			New here? <Link href={resolve('/(signed-out)/signup')} label="Set up a Practice" />. Your
			first three clients are free.
		</p>
	</stack-l>
{/snippet}

{#snippet content()}
	{#if data.type === 'staff-picker'}
		<!--
			Always at least one: `+page.ts` redirects a Staff member with no
			Membership to `/no-practice` rather than handing this an empty list
			(#745).
		-->
		<PracticeChooser
			practices={data.memberships.map((membership) => ({
				...membership,
				href: resolve('/practices/[practiceId]', { practiceId: membership.practiceId })
			}))}
		/>
	{:else if hasNoCare}
		<!--
			#1116: two people reach this state -- one whose Practice has not
			set her care up yet, and one who signed in with an address her
			Practice does not hold -- so it gives what to do about each,
			and then the way out of the session itself. ADR-0021's rule for
			a screen that reports a state: say what has happened (the
			heading) and what to do next.
		-->
		<!-- Two halves of one answer, so one group (#2020). -->
		<stack-l space="var(--space-related)">
			<p>{NO_CARE_MESSAGE}</p>
			<p>{NO_CARE_WRONG_ADDRESS_MESSAGE}</p>
		</stack-l>
		<SignOutButton signOut={handleSignOut} />
	{:else}
		<!--
			#312: every Engagement her Portal Account reaches, across every
			Practice, past and present -- a completed one stays listed and
			stays openable (ADR-0015). `+page.ts` already redirects straight
			through when there is only one, so this only ever renders with
			two or more.

			A door each (#2027), as the Staff chooser above is: the
			Engagement's label is the door's name and its status the line
			under it, which `DoorLink` joins as the link's description, so
			the status is heard after the name and never as part of it.
			Telling two Engagements at one Practice apart is the name's job
			(#310): `engagementLabel` folds in when each began.
		-->
		<ul class="doors">
			{#each data.engagements as engagement (engagement.engagementId)}
				<li>
					<DoorLink
						href={resolve('/portal/(authenticated)/engagements/[engagementId]', {
							engagementId: engagement.engagementId
						})}
						label={engagementLabel(engagement, engagement.practiceTimezone)}
						description={engagementStatusLabel(engagement.status)}
					/>
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

{#if data.type === 'signed-out'}
	<LandingPage {title} {greeting} content={doors} />
{:else}
	<EntryPage {title} {content} />
{/if}

<style>
	@layer components {
		.new-here {
			margin: 0;
			color: var(--color-on-surface-variant);
		}

		/* `PracticeChooser`'s own stack, for the one chooser that is not
		   a Practice (#2027, #2020). */
		.doors {
			display: flex;
			flex-direction: column;
			gap: var(--space-related);
			margin: 0;
		}

		.doors > li {
			display: flex;
			flex-direction: column;
		}
	}
</style>
