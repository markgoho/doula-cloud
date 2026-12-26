<script lang="ts">
	import Link from '$ui/atoms/Link.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '$ui/atoms/Button.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import { CheckAct } from '#lib/checkAct.svelte.js';
	import { findStaff, LOOKUP_EMAIL_FIELD, lookupErrors, type FoundStaff } from '#lib/staffLookup.js';

	let email = $state('');

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}

	const lookup = new CheckAct<FoundStaff[]>({ onsignedout: signedOut });
	const errors = $derived(lookup.errors);
	const found = $derived(lookup.value);
	const errorFor = (field: string) => errors.find((error) => error.targetId === field)?.message;

	async function lookUp(event: SubmitEvent) {
		event.preventDefault();
		const local = lookupErrors(email);
		if (local.length > 0) return lookup.refuse(local);
		await lookup.run(() => findStaff(email));
	}
</script>

<svelte:head><title>Reset two-factor authentication – DoulaCloud operations</title></svelte:head>

{#if page.data.operator}
	<BackLink href={resolve('/practices/(browse)')} label="Back to Practices" />
	<ErrorSummary {errors} />
	<Heading level={1} text="Reset two-factor authentication" />
	<p class="sub">Ask the person on the call for the email address they sign in with.</p>
	<form novalidate onsubmit={lookUp}>
		<stack-l>
			<LabeledField id={LOOKUP_EMAIL_FIELD} label="Sign-in email address" error={errorFor(LOOKUP_EMAIL_FIELD)}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						type="email"
						autocomplete="off"
						value={email}
						onInput={(next) => (email = next)}
					/>
				{/snippet}
			</LabeledField>
			<Button label="Find" type="submit" loading={lookup.isSending} />
		</stack-l>
	</form>
	{#if found}
		<section role="status">
			<stack-l>
				{#if found.length === 0}
					<Heading level={2} text="No one signs in with that email address" />
					<p>Check the spelling with the person. A Staff member who was deleted is not found.</p>
				{:else}
					<Heading level={2} text="Who signs in with {email.trim()}" />
					<ul class="found">
						{#each found as staff (staff.staffId)}
							<li>
								<Link href={resolve('/staff/[staffId]/two-factor', { staffId: staff.staffId })} label={staff.name} />,
								{staff.email}.
								{staff.practiceNames.length === 0 ? 'At no Practice.' : `At ${staff.practiceNames.join(', ')}.`}
							</li>
						{/each}
					</ul>
				{/if}
			</stack-l>
		</section>
	{/if}
{/if}

<style>
	.found {
		padding-inline-start: var(--space-4);
		overflow-wrap: anywhere;
	}
</style>
