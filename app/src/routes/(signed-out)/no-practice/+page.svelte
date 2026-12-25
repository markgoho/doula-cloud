<script lang="ts">
	/*
	 * Where a signed-in identity that belongs to neither population lands
	 * (#745).
	 *
	 * Different people arrive here and they are in the same state:
	 * someone whose signup half-landed -- the Identity Platform account
	 * created, `POST /api/staff/signup` refused -- and a Staff member whose
	 * last Membership was removed, or whose last Practice was deleted. Both
	 * hold a live session that resolves to no Practice, and before this
	 * screen both were shown `no matching staff account`, which names an
	 * internal lookup and offers no way forward. ADR-0021's rule for a screen that reports a
	 * failure is that it says what happened and what to do next, so this
	 * one names the state and gives the two real routes out of it: start a
	 * Practice, or wait to be invited to one.
	 *
	 * It composes EntryPage, Link and SignOutButton and writes no CSS of
	 * its own -- the CLAUDE.md block on new components while #518 is open
	 * exempts exactly that.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { apiFetch } from '#lib/api.js';
import { readRoute, routeRequest } from '#lib/bffRoute.js';
	import { signOutTo } from '#lib/signOutTo.js';
	import { decideLanding, type SessionInfo } from '#lib/landing.js';
	import Link from '#lib/components/atoms/Link.svelte';
	import SignOutButton from '#lib/components/molecules/SignOutButton.svelte';
	import { takeArrival } from '#lib/outcome.js';
	import EntryPage from '#lib/components/templates/EntryPage.svelte';

	/*
	 * This screen makes a claim about the reader's account, so it checks
	 * the claim rather than trusting whoever sent her here. It reads the
	 * staff session directly instead of through `probeSession`, which
	 * collapses "no staff row" and "no session at all" into one
	 * `undefined` -- and those two are different people: the first belongs
	 * here, the second belongs on the login screen.
	 */
	const outcome = takeArrival();

	onMount(async () => {
		let response: Response;
		try {
			response = await apiFetch(...routeRequest('GET /api/staff/session', {}));
		} catch {
			// Offline, or a rewrite miss. The screen below is still true of
			// whoever was sent here, so it stays.
			return;
		}
		if (response.status === 401) {
			await goto(resolve('/(signed-out)/login'));
			return;
		}
		if (!response.ok) return;

		const session = await readRoute('GET /api/staff/session', response);
		// She has a Practice after all -- a stale tab, or a bookmark kept
		// after an invitation was accepted. Asked through `decideLanding`,
		// which owns this question for every screen that asks it, and
		// answered by `/`, which owns where a person with one goes.
		if (decideLanding(session).type !== 'no-practice') await goto(resolve('/(signed-out)'));
	});
</script>

{#snippet content()}
	<!-- One explanation, so one group (#2020): EntryPage's own step set
	     each paragraph a section apart. -->
	<stack-l space="var(--space-related)">
		<p>
			You're signed in, but this account isn't part of a Practice. That happens when setting up a
			Practice stopped part-way through, when your last Practice removed you, or when it was deleted.
		</p>
		<p>There are two ways on from here.</p>
		<ul>
			<!-- A `<p>`, because the link is inside a sentence: `Link` reads the
			     paragraph as that, and draws inline rather than as a 44px box
			     that would push the sentence's lines apart (#1828). -->
			<li>
				<p>
					<Link href={resolve('/(signed-out)/signup')} label="Set up a Practice" />. You keep this
					email address, and this account becomes its Owner.
				</p>
			</li>
			<li>
				Wait for an invitation. An Owner or Admin at an existing Practice can invite this email address,
				and the invitation arrives by email.
			</li>
		</ul>
	</stack-l>

	<Link href={resolve('/(person)/account')} label="Your account" />

	<SignOutButton signOut={() => signOutTo('/(signed-out)/login')} />
{/snippet}

<EntryPage title="Your account isn't part of a Practice" {outcome} {content} />
