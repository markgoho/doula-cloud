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
	 * The bar stays the reduced one, and each chooser carries the person and
	 * her way out on the page (#3586): who is signed in and Sign out, as the
	 * `inline` form of `AvatarMenu` draws them in the Staff More drawer. The
	 * earlier reasoning, that each destination is one click from a shell
	 * that has sign-out, left out the person who needs it most here, the one
	 * signed in as somebody else. Account is offered to Staff only, and
	 * feedback to neither: both need a Practice or an Engagement the chooser
	 * does not have. A Portal Account has no name of its own, so it is named
	 * by the address it signs in with. The empty portal state keeps its own
	 * Sign out (#1116), and says what to do about each of its two causes.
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
	import AvatarMenu from '#lib/components/molecules/AvatarMenu.svelte';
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
		engagementStatusLabel,
		engagementWhen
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
	 * Each population signs out to its own login (#153). Unlike
	 * `/no-practice`, which re-probes the session in its own `onMount`, `/`
	 * answers in a `load`, so this refreshes what that cached.
	 */
	async function signOutTo(login: '/(signed-out)/login' | '/portal/(signed-out)/login'): Promise<SignOutOutcome> {
		const outcome = await signOutOfSession({
			// No Practice or Engagement chosen, so no scoped push subscription
			// to unregister.
			pushOwner: undefined,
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
			await goto(resolve(login));
		}
		return outcome;
	}

	const signOutOfClientSession = () => signOutTo('/portal/(signed-out)/login');
	const signOutOfStaffSession = () => signOutTo('/(signed-out)/login');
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
			first three births are free.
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
		<div class="account">
			<AvatarMenu
				inline
				firstName={data.person.firstName}
				lastName={data.person.lastName}
				email={data.person.email}
				accountHref={resolve('/(person)/account')}
				signOut={signOutOfStaffSession}
			/>
		</div>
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
		<SignOutButton signOut={signOutOfClientSession} />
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
			Telling two Engagements at one Practice apart is the line's job
			(#310, #3586): `engagementWhen` gives the due date she knows, or
			when it began where the BFF sends none (never after a loss).
		-->
		<ul class="doors">
			{#each data.engagements as engagement (engagement.engagementId)}
				<li>
					<DoorLink
						href={resolve('/portal/(authenticated)/engagements/[engagementId]', {
							engagementId: engagement.engagementId
						})}
						label={engagement.careOf ? `${engagement.careOf}'s care` : engagement.practiceName}
						description={`${engagement.careOf ? `${engagement.practiceName}, ` : ''}${engagementWhen(engagement, engagement.practiceTimezone)}, ${engagementStatusLabel(engagement.status)}`}
						variant="row"
					/>
				</li>
			{/each}
		</ul>
		<div class="account">
			<AvatarMenu
				inline
				firstName={data.signInAddress || 'Your account'}
				signOut={signOutOfClientSession}
			/>
		</div>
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

		.account {
			margin-inline-start: calc(-1 * var(--space-4));
		}

		.doors > li {
			display: flex;
			flex-direction: column;
		}
	}
</style>
