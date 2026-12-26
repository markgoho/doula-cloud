<script lang="ts">
	/*
	 * Turning a person's own second factor off (#606), in a dialog over Your
	 * account. The step-up Identity Platform demands of an already-enrolled
	 * identity is `ReauthPrompt`'s (#694).
	 */
	import type { User } from 'firebase/auth';
	import { goto } from '$app/navigation';
	import { apiBaseURL } from '#lib/api.js';
	import { routeRequest } from '#lib/bffRoute.js';
	import { refusalMessage } from '#lib/formErrors.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import { staffLoginAfterSessionEnded } from '#lib/sessionEnded.js';
	import ReauthPrompt from '#lib/components/molecules/ReauthPrompt.svelte';
	import ServiceRefusal from './ServiceRefusal.svelte';

	let { email, onCancel }: { email: string; onCancel: () => void } = $props();

	const submission = new FormSubmission();

	/*
	 * `DELETE /api/staff/mfa` reads two proofs at once: the `__session` cookie
	 * already on this request (`credentials: 'include'`), and the Bearer token
	 * as proof that the sign-in just happened (staffauth/reauth.go). Success
	 * ends every live session for the identity, this one included, so there is
	 * nothing left to show here: the way on is signing in again.
	 */
	async function turnOff(user: User): Promise<void> {
		const idToken = await user.getIdToken();
		const [path, init] = routeRequest(
			'DELETE /api/staff/mfa',
			{},
			{ credentials: 'include', headers: { Authorization: `Bearer ${idToken}` } }
		);
		const response = await fetch(`${apiBaseURL()}${path}`, init);
		// Thrown: `ReauthPrompt` reads a rejection as the act's own refusal and shows its words.
		if (!response.ok) throw new Error(await refusalMessage(response));
		await goto(staffLoginAfterSessionEnded());
	}
</script>

<ReauthPrompt
	idPrefix="account-mfa"
	{email}
	prompt="You'll be signed out, and sign in again with only your password."
	confirmLabel="Turn off"
	confirmVariant="destructive"
	{submission}
	onAuthenticated={turnOff}
	{onCancel}
/>
<ServiceRefusal {submission} />
