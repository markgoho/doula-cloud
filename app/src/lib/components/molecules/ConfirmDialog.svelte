<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ErrorLink } from '#lib/formErrors.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import WarningText from '#lib/components/atoms/WarningText.svelte';
	import { cancelOnEscape } from '#lib/components/cancelOnEscape.js';
	import Dialog from './Dialog.svelte';

	/*
	 * The one confirmation mechanism for every destructive/irreversible
	 * action in the app (#473). Deliberately no typed-name confirmation and
	 * no generic "OK" -- the confirm button always names the action it
	 * takes, so a person reads what they are about to do rather than
	 * dismissing a familiar shape.
	 *
	 * `error` is the one addition #804 makes: a rejected `onConfirm` leaves
	 * the dialog open (below), and the native `<dialog>` this renders on
	 * (`Dialog.svelte`) sits in the browser's top layer above a `::backdrop`
	 * -- so a caller's failure has to be rendered in here to stay readable
	 * while the dialog is still open, not in the page behind it. This is a
	 * control's own operation outcome, not a refused form (#467's own
	 * distinction), so it renders as `Notice`, matching every other
	 * section-local outcome in the app rather than growing an `ErrorSummary`.
	 *
	 * #1082 settled that `error` stays a `string` rather than widening to
	 * carry field-targeted entries, and the reason is the `inert` above:
	 * an `ErrorSummary`'s entries are fragment links, and HTML's
	 * fragment-focusing steps cannot focus an inert element, so every
	 * targeted entry rendered in here would point at a control nobody can
	 * reach. A caller whose refusal names a control on the form behind
	 * closes this dialog and hands the refusal to that form's own summary
	 * instead -- see the Client-edit override confirm, and the modal
	 * `Dialog` paragraph of docs/design/govuk-alignment.md.
	 */
	interface Properties {
		open?: boolean;
		title: string;
		/**
		 * Undefined where it would read as done beside `error` (#4478).
		 */
		consequence: string | undefined;
		confirmLabel: string;
		/**
		 * `false` for an act that destroys nothing and can be taken back
		 * (#4484): the consequence is plain text and the button the usual one.
		 */
		isDestructive?: boolean;
		cancelLabel?: string;
		error?: string;
		/**
		 * Where the refusal is settled first, on other pages (#4290). Not the
		 * field-targeted entries ruled out above: these leave the page. The
		 * act cannot happen yet, so the refusal takes the consequence's place;
		 * past two links it draws the first and counts the rest. Both keep the
		 * dialog on a 568px screen without scrolling.
		 */
		errorLinks?: readonly ErrorLink[];
		onConfirm: () => void | Promise<void>;
		onCancel?: () => void;
		/**
		 * One optional field that goes with the act, such as a reason (#3328).
		 */
		children?: Snippet;
	}

	let {
		open = $bindable(false),
		title,
		consequence,
		confirmLabel,
		isDestructive = true,
		cancelLabel = 'Cancel',
		error,
		errorLinks = [],
		onConfirm,
		onCancel,
		children
	}: Properties = $props();

	const LINKS_THAT_FIT = 2;
	const shownLinks = $derived(errorLinks.length > LINKS_THAT_FIT ? errorLinks.slice(0, 1) : errorLinks);
	const isHeld = $derived(Boolean(error) && errorLinks.length > 0);

	let isConfirming = $state(false);

	async function handleConfirm() {
		isConfirming = true;
		try {
			await onConfirm();
			open = false;
		} catch {
			// Left open on purpose -- the caller sets `error` in response to
			// the rejection, and this component renders it above (#804).
		} finally {
			isConfirming = false;
		}
	}

	function handleCancel() {
		open = false;
		onCancel?.();
	}
</script>

<Dialog bind:open label={title} initialFocus="heading">
	<div class="content" {@attach open && cancelOnEscape(handleCancel)}>
		<Heading level={2} text={title} />
		{#if consequence && !isHeld && isDestructive}
			<WarningText message={consequence} />
		{:else if consequence && !isHeld}
			<Text text={consequence} />
		{/if}
		{@render children?.()}
		{#if error && isHeld}
			<Notice variant="error" message={error}>
				<ul class="error-links">
					{#each shownLinks as link (link.href)}
						<li><Link href={link.href} label={link.label} variant="error" /></li>
					{/each}
					{#if errorLinks.length > shownLinks.length}
						<li>And {errorLinks.length - shownLinks.length} more</li>
					{/if}
				</ul>
			</Notice>
		{:else if error}
			<Notice variant="error" message={error} />
		{/if}
		<div class="actions">
			<Button label={cancelLabel} variant="secondary" onClick={handleCancel} />
			<Button
				label={confirmLabel}
				variant={isDestructive ? 'destructive' : 'primary'}
				loading={isConfirming}
				onClick={handleConfirm}
			/>
		</div>
	</div>
</Dialog>

<style>
	@layer components {
		.content {
			display: flex;
			flex-direction: column;
			gap: var(--space-4);
		}

		.error-links {
			display: grid;
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.error-links > li {
			margin: 0;
		}

		.actions {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-3);
		}
	}
</style>
