<script lang="ts">
	/*
	 * The shell for a signed-in Staff screen that belongs to the person and
	 * has no Practice in its address: Your account and its question pages, and
	 * two-factor enrollment. The address having no Practice (#437) says what
	 * the page's facts reach, not where the person is: they came from a
	 * Practice, and its nav stays beside the page.
	 *
	 * Which Practice: the one this tab was last in, or else the one signing in
	 * would land on (`decideLanding`). There is no nav for a person in no
	 * Practice, one who has yet to choose, and one the Practice refuses until
	 * they set up two-factor authentication or agree to its Terms.
	 *
	 * loadAccountSession() memoizes the fetch this layout and the pages both
	 * need, so mounting together costs one request, not two.
	 */
	import { onDestroy } from 'svelte';
	import { forgetAccountRead } from '#lib/accountRead.svelte.js';
	import { rememberOwnPicture } from '#lib/personPictures.svelte.js';
	import { lastSessionHeld } from '#lib/practiceSession.js';
	import { signOutTo } from '#lib/signOutTo.js';
	import type { SessionInfo } from '#lib/landing.js';
	import ArrivalNotice from '#lib/components/molecules/ArrivalNotice.svelte';
	import type { PracticeSession } from '../practices/[practiceId]/+layout.js';
	import StaffFrame from '../StaffFrame.svelte';
	import { navPracticeOf, readNavPractice } from './navPractice.js';
	import { loadAccountSession } from './session.svelte.js';

	let { children } = $props();

	let person = $state<SessionInfo | undefined>();
	let practice = $state.raw(lastSessionHeld<PracticeSession>());

	/*
	 * An effect, not onMount (#2044): it follows `accountSaves`, so a save on
	 * one of Your account's question pages (see `resetAccountSession`) runs
	 * this again, and the nav names the person by the name just saved.
	 */
	$effect(() => {
		void readPerson(loadAccountSession());
	});

	async function readPerson(read: ReturnType<typeof loadAccountSession>) {
		const result = await read;
		if (!result.ok) return;
		person = result.session;
		rememberOwnPicture(person.staffId, person.pictureVersion);
		const membership = navPracticeOf(person, practice?.practiceId);
		if (membership?.practiceId !== practice?.practiceId) {
			practice = membership && (await readNavPractice(person, membership));
		}
	}

	onDestroy(forgetAccountRead);
</script>

<StaffFrame
	practiceId={practice?.practiceId}
	practiceSession={practice}
	{person}
	signOut={() => signOutTo('/(signed-out)/login')}
>
	<ArrivalNotice />
	{@render children()}
</StaffFrame>
