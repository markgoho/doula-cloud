<script lang="ts" module>
	export const hasModal = true;
</script>

<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';

	// The style guide never really removes anyone -- each demo below drives
	// the component with a stub it treats exactly like the real thing.
	const succeeds = async () => {};

	let isOpenSucceeds = $state(false);
	let isOpenFails = $state(false);
	let failError = $state('');
	let isOpenHeld = $state(false);
	let heldError = $state('');

	async function isHeld() {
		heldError = 'Withdraw the open Offers before you remove this Staff member.';
		throw new Error(heldError);
	}

	// The real shape every call site uses (#804): set `error` in the catch,
	// pass it to ConfirmDialog, and it renders inside the dialog rather
	// than behind it.
	async function fails() {
		failError = '';
		try {
			throw new Error('demo failure');
		} catch (error_) {
			failError = error_ instanceof Error ? error_.message : 'demo failure';
			throw error_;
		}
	}
</script>

<stack-l space="var(--space-6)">
	<h1>Confirm dialog</h1>

	<section>
		<h2>Default</h2>
		<p>
			The one confirmation mechanism for a destructive action: a stated consequence, a
			<code>Cancel</code>, and a confirm button whose label names the action rather than a generic
			"OK".
		</p>
		<Button
			label="Remove Anne-Marie Ochieng-Whitfield from the Practice"
			variant="destructive"
			onClick={() => (isOpenSucceeds = true)}
		/>
		<ConfirmDialog
			bind:open={isOpenSucceeds}
			title="Remove Anne-Marie Ochieng-Whitfield from the Practice"
			consequence="This removes Anne-Marie from the Practice, ending every Engagement Anne-Marie is working on. This can't be undone."
			confirmLabel="Remove Anne-Marie Ochieng-Whitfield from the Practice"
			onConfirm={succeeds}
		/>
	</section>

	<section>
		<h2>A failing confirm</h2>
		<p>
			Click through to see the dialog stay open when <code>onConfirm</code> rejects, with the error
			rendered inside the dialog rather than behind it (#804).
		</p>
		<Button
			label="Decline this offer"
			variant="destructive"
			onClick={() => (isOpenFails = true)}
		/>
		<ConfirmDialog
			bind:open={isOpenFails}
			title="Decline this offer"
			consequence="This offer cannot be reinstated once declined, and the Practice that sent it is told straight away."
			confirmLabel="Decline this offer"
			error={failError}
			onConfirm={fails}
		/>
	</section>

	<section>
		<h2>Something to settle first</h2>
		<p>
			Where the refusal is settled on another page, <code>errorLinks</code> draws a link to it under the
			message, in the place of the consequence. Two are drawn; past two, the first and a count, because a
			dialog never scrolls (#4290).
		</p>
		<Button label="Remove from this Practice" variant="destructive" onClick={() => (isOpenHeld = true)} />
		<ConfirmDialog
			bind:open={isOpenHeld}
			title="Remove from this Practice"
			consequence="Tamsin Reyes loses access to this Practice's Clients immediately."
			confirmLabel="Remove from this Practice"
			error={heldError}
			errorLinks={[
				{ href: '/style-guide/confirm-dialog#millie', label: 'Millie Boyd, Birth' },
				{ href: '/style-guide/confirm-dialog#dana', label: 'Dana Pruitt, Postpartum' }
			]}
			onConfirm={isHeld}
		/>
	</section>
</stack-l>
