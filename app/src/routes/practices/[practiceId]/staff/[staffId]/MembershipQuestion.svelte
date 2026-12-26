<script lang="ts">
	/*
	 * One fact of a Membership, asked as its own question page (#2041): the
	 * roles page, the employment type page and the color page (#4589) are
	 * this, each with its own question, controls and save. A Change on the Staff member's page opens one,
	 * the save returns to that page, and the page says what changed in a
	 * status Notice (`outcome.ts`) -- GOV.UK's Summary list row action and
	 * Question pages, the record-page row of `govuk-alignment.md`.
	 *
	 * An Owner's or an Admin's, matching the endpoint's own guard: a Doula,
	 * and an Admin at an Owner's address where only an Owner may answer, meet
	 * a notice saying who can, not a 403 after they answer. Drawing, never a
	 * gate.
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { onMount, type Snippet } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import type { StaffSummary } from '#lib/staff.js';
	import { orOpenOffers } from '#lib/openOffers.js';
	import { isOwnerOrAdmin, rosterRefusal } from '#lib/roles.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { FormSubmission, orThrownErrors, type FormError } from '#lib/formSubmission.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { LOADED_PAGE, PageRead } from '#lib/pageRead.svelte.js';
	import QuestionPage from '#lib/components/templates/QuestionPage.svelte';
	import { staffRoute } from './staffRoute.svelte.js';
	import { loadMemberInRoster, memberHref } from './member.js';

	interface Properties {
		/**
		 * What the page changes, in a running sentence: "roles",
		 * "employment type".
		 */
		subject: string;
		/**
		 * The question, which names the person (#463's rule: no pronoun).
		 */
		question: (name: string) => string;
		/**
		 * Called once with the Membership as it stands and the roster it is on,
		 * so the page opens on the stored answer. What it throws is drawn in
		 * place of the question.
		 */
		start: (member: StaffSummary, members: readonly StaffSummary[]) => void;
		/**
		 * The refusals a submit meets before it is sent, or none.
		 */
		validate?: () => FormError[];
		/**
		 * Saves the answer, and gives what the Staff member's page says once it
		 * has landed.
		 */
		save: (member: StaffSummary, practiceId: string) => Promise<string>;
		/**
		 * Whether an Admin may answer it about an Owner too.
		 */
		isAdminsForOwners?: boolean;
		/**
		 * The control each field the BFF can refuse is asked with.
		 */
		fieldIds?: Record<string, string>;
		controls: Snippet<[FormSubmission]>;
	}

	let { subject, question, start, validate = () => [], save, isAdminsForOwners = false, fieldIds = {}, controls }: Properties = $props();

	const route = staffRoute();
	const backHref = $derived(memberHref(route.practiceId, route.staffId));

	const memberRead = new PageRead<StaffSummary>();
	const member = $derived(memberRead.value);
	const isRefused = $derived(!isOwnerOrAdmin(route.session) || (!isAdminsForOwners && member !== undefined && !route.canChange(member)));
	const submission = new FormSubmission();

	onMount(async () => {
		if (isRefused) return;
		await memberRead.load(async () => {
			const loaded = await loadMemberInRoster(apiFetchWithSession, route.practiceId, route.staffId);
			start(loaded.member, loaded.members);
			return loaded.member;
		}, "We couldn't load this Staff member.");
	});

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			const refusals = validate();
			if (refusals.length > 0) return refusals;
			await gotoWithOutcome(backHref, await save(member!, route.practiceId));
		}, orOpenOffers(route.practiceId, fieldIds, orThrownErrors(fieldIds)));
	}
</script>

<!-- Passed only while there is a refusal, never declared as a child of
     the Template, so a first visit is not titled "Error: " (#1705). -->
{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet refusal()}
	<Notice variant="info" message={rosterRefusal(route.session, `change ${subject}`, `change an owner's ${subject}`)} />
{/snippet}

{#snippet back()}
	<Link href={backHref} label="Back" />
{/snippet}

{#if member && !isRefused}
	<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `QuestionPage` stacks its own regions, so the `<form>` here exists to put the submit inside the form that owns the inputs, not to arrange anything. -->
	<form onsubmit={handleSubmit} novalidate {@attach keepsTyped(() => 'membership')}>
		<QuestionPage
			journey={`Changing ${member.name}'s ${subject}`}
			steps={[]}
			cancelHref={backHref}
			question={{ as: 'legend', text: question(member.name) }}
			errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
		>
			{#snippet content()}
				{@render controls(submission)}
			{/snippet}

			{#snippet actions()}
				<Button type="submit" label="Save" loading={submission.isSubmitting} />
			{/snippet}
		</QuestionPage>
	</form>
{:else}
	<FormPage
		title={`Change ${subject}`}
		fieldsets={isRefused ? [{ content: refusal }] : []}
		actions={back}
		read={isRefused ? LOADED_PAGE : memberRead.frame('Loading this Staff member')}
	/>
{/if}
