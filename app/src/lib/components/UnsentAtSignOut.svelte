<script lang="ts">
	/*
	 * Asked once in the app's root, because a person signs out from many screens.
	 * There are two answers and no third (#1932): what is not sent stays with the
	 * session, or is deleted with it.
	 */
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import { signOutQuestion } from '#lib/unsentAtSignOut.svelte.js';

	const asked = $derived(signOutQuestion.asked);
	const them = $derived(asked?.count === 1 ? 'it' : 'them');
</script>

{#if asked}
	<!-- A box around it: `Dialog` does not open in a parent with none, and the app's root has `display: contents`. -->
	<div>
		<ConfirmDialog
			open
			title="{asked.count} not sent yet"
			consequence="Signing out deletes {them}."
			confirmLabel="Delete {them} and sign out"
			cancelLabel="Stay signed in"
			onConfirm={() => asked.answer(true)}
			onCancel={() => asked.answer(false)}
		/>
	</div>
{/if}
