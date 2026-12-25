<script lang="ts">
	/*
	 * Where an Owner or an Admin states the Practice's name again (#1540). The name she
	 * typed at signup is otherwise permanent: a misspelling stays, and a
	 * doula who started under her own name cannot take a business name.
	 *
	 * The screen opens on the name already on the Practice session, so it
	 * reads nothing of its own. Saving re-runs the Practice layout's load
	 * (`invalidateAll`), which is what moves the name in the header and on
	 * every other screen under this Practice.
	 *
	 * Owner or Admin (the BFF is the authority). The hub shows the link to
	 * them alone, but a URL typed by anyone else lands on the name as a
	 * fact, not on a Save button that exists only to be refused.
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { page } from '#lib/appState.svelte.js';
	import { onSavedInPanel } from '#lib/panelContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { invalidateAll } from '$app/navigation';
	import { savePracticeName } from '#lib/practiceName.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import { errorsFromCause } from '#lib/formErrors.js';
	import { FormSubmission, type FormError } from '#lib/formSubmission.svelte.js';
	import type { PracticeSession } from '../../+layout.js';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';

	const onSaved = onSavedInPanel();

	const nameId = 'practice-name';

	const session = $derived((page.data as { session: PracticeSession }).session);
	let canChangeName = $derived(isOwnerOrAdmin(session));

	// Local to the screen so typing does not touch the session until the
	// BFF has accepted it. Seeded once from the session; a save replaces it
	// with the name the BFF stored (trimmed).
	let name = $state((page.data as { session: PracticeSession }).session.practiceName);
	// The name the last save stored, or empty. A status Notice (not plain
	// text) so a screen reader hears it, and it names the result and what
	// follows. Cleared when the field is edited again, so it never
	// describes a state that no longer holds.
	let savedName = $state('');
	const submission = new FormSubmission();

	// A refusal keyed to the `name` field lands on the control and in the
	// summary's link to it (docs/api-design.md section 7 rule 4).
	function mapRefusal(refusal: unknown): FormError[] {
		return Array.isArray(refusal) ? refusal : errorsFromCause(refusal, { name: nameId });
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		savedName = '';
		await submission.run(async () => {
			const saved = await savePracticeName(apiFetchWithSession, page.params.practiceId!, name);
			name = saved.name;
			savedName = saved.name;
			onSaved();
			await invalidateAll();
		}, mapRefusal);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet readOnlyFields()}
	<SummaryList rows={[{ label: 'Practice name', value: session.practiceName }]} />
	<Notice variant="info" message="Only a Practice Owner or Admin can change the Practice name." />
{/snippet}

{#snippet fields()}
	{#if savedName !== ''}
		<Notice
			variant="status"
			message={`Practice name changed to ${savedName}. Your Clients see it from now on.`}
		/>
	{/if}
	<!--
		GOV.UK's rule for a consequence a person can still act on: say it
		before the press. Where a Client meets the name is the field's one
		hint; where the old name stays (a sent Contract, Stripe's own copy)
		is a short list under the box (#2023, #3617).
	-->
	<LabeledField
		id={nameId}
		label="Practice name"
		hint="Clients see this on the portal, your page, emails and new Contracts"
		isLabelHidden
		error={submission.errorFor(nameId)}
	>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput
				{id}
				{describedBy}
				{invalid}
				value={name}
				onInput={(value) => {
					name = value;
					savedName = '';
				}}
				autocomplete="organization"
			/>
		{/snippet}
	</LabeledField>
	<stack-l space="var(--space-related)">
		<Heading level={2} variant="card" text="These keep the old name" />
		<ul class="kept">
			<li><Icon name="signature" size={20} />Contracts already sent or signed</li>
			<li><Icon name="arrow-square-out" size={20} />Your page's web address</li>
			<li><Icon name="credit-card" size={20} />Your name on card statements. You change that in Stripe</li>
		</ul>
	</stack-l>
{/snippet}

{#snippet actions()}
	{#if canChangeName}
		<Button type="submit" label="Save" loading={submission.isSubmitting} />
	{/if}
{/snippet}

<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `FormPage` stacks each fieldset's content itself, so the `<form>` here owns the submit and arranges nothing; a `StackedForm` would put a second, empty stack around one child. -->
<form onsubmit={save} novalidate {@attach keepsTyped(() => 'practice-name')}>
	<FormPage
		title="Practice name"
		fieldsets={[{ content: canChangeName ? fields : readOnlyFields }]}
		{actions}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	/>
</form>

<style>
	@layer components {
		.kept {
			display: grid;
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.kept li {
			display: flex;
			gap: var(--space-2);
			align-items: center;
		}

		.kept :global(svg) {
			flex: none;
			color: var(--color-on-surface-muted);
		}
	}
</style>
