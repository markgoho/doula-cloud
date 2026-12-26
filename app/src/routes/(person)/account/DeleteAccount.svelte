<script lang="ts">
	/*
	 * Deleting a person's own login (#892), the third direction ADR-0033
	 * records: a person asking DoulaCloud, where Erasure is a Client asking
	 * their Practice and Deletion is a Practice asking DoulaCloud.
	 *
	 * What goes and what stays is said in the dialog, before the act. The
	 * second half matters as much as the first: someone leaving a Practice has
	 * every reason to fear taking its record of their work along.
	 */
	import { signOut } from 'firebase/auth';
	import { getFirebaseAuth } from '#lib/firebase.js';
	import { DELETE_LOGIN } from '#lib/loginDeletion.js';
	import { signOutTo } from '#lib/signOutTo.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';

	let { open = $bindable(), isBillingOn }: { open: boolean; isBillingOn: boolean } = $props();

	let refusal = $state('');

	$effect.pre(() => {
		if (open) refusal = '';
	});

	async function deleteAccount() {
		refusal = '';
		const ended = await signOutTo('/(signed-out)/login', { act: DELETE_LOGIN });
		if (!ended.ok) {
			// Shown as the server worded it, because the last-Owner refusal names the Practices in the way (#804).
			refusal = ended.message;
			throw new Error(ended.message);
		}
		// A stale SDK session in this tab is not something to leave behind (#167).
		void signOut(getFirebaseAuth());
	}
</script>

<ConfirmDialog
	bind:open
	title="Delete your account"
	consequence={refusal ? undefined : "You're signed out everywhere and leave every Practice you work at. It can't be undone."}
	confirmLabel="Delete your account"
	error={refusal}
	onConfirm={deleteAccount}
>
	{#if !refusal}
		<Text
			text="Your Messages, Visits, and Contracts stay with those Practices. {isBillingOn ? 'Claims already sent to a payer and Superbills already issued' : 'Superbills already issued'} keep your name. DoulaCloud keeps a record that you had an account and deleted it."
		/>
	{/if}
</ConfirmDialog>
