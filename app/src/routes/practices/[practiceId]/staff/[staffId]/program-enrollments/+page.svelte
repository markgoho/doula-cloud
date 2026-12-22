<script lang="ts">
	/*
	 * One doula's Program enrollments and her New York Certification
	 * Statement (#3468, spec #3461). She records her own here; an Owner or
	 * Admin records them for her, from the doulas-by-programs grid on
	 * Claims. The server refuses anyone else, so the screen draws no
	 * gate of its own: a refused read says so.
	 *
	 * The page shows what is recorded, then one form to record or change an
	 * enrollment (choosing the program loads what is there; it asks for a
	 * group only where the Practice bills as one, #3869), then the
	 * Certification Statement date where a program asks for it, with the
	 * renewal date worked out from it.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { refusalErrors } from '#lib/formErrors.js';
	import { FormSubmission, orServiceProblem } from '#lib/formSubmission.svelte.js';
	import { formatCalendarDay } from '#lib/dates.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import {
		billerRowsFor,
		loadEnrollmentRecord,
		saveCertification,
		saveEnrollment,
		STATUS_LABELS,
		type Enrollment,
		type EnrollmentRecord,
		type EnrollmentStatus
	} from '#lib/programEnrollment.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../../+layout.js';
	import EnrollmentTasks from '../../../enrollment-tasks/EnrollmentTasks.svelte';

	const ids = {
		program: 'enrollment-program',
		providerId: 'enrollment-provider-id',
		status: 'enrollment-status',
		effectiveFrom: 'enrollment-effective-from',
		revalidationDue: 'enrollment-revalidation-due',
		groupNpi: 'enrollment-group-npi',
		signedOn: 'certification-signed-on'
	} as const;

	const session = $derived((page.data as { session: PracticeSession }).session);
	const practiceId = $derived(page.params.practiceId!);
	const staffId = $derived(page.params.staffId!);
	const isOwn = $derived(session.staffId === staffId);

	const recordRead = new PageRead<EnrollmentRecord>();
	const record = $derived(recordRead.value);
	const submission = new FormSubmission();
	const certificationSubmission = new FormSubmission();
	let savedMessage = $state('');

	let payerId = $state('');
	let providerId = $state('');
	let status = $state<EnrollmentStatus>('applied');
	let effectiveFrom = $state('');
	let revalidationDue = $state('');
	let groupNpi = $state('');
	let signedOn = $state('');

	const program = $derived(record?.programs.find((candidate) => candidate.payerId === payerId));

	function choose(id: string, from: EnrollmentRecord | undefined = record) {
		payerId = id;
		const existing = from?.enrollments.find((enrollment) => enrollment.payerId === id);
		providerId = existing?.providerId ?? '';
		status = existing?.status ?? 'applied';
		effectiveFrom = existing?.effectiveFrom ?? '';
		revalidationDue = existing?.revalidationDue ?? '';
		groupNpi = existing?.groupNpi ?? '';
	}

	onMount(() =>
		recordRead.load(async () => {
			const read = await loadEnrollmentRecord(apiFetchWithSession, practiceId, staffId);
			choose(read.programs[0]?.payerId ?? '', read);
			signedOn = read.certification.signedOn;
			return read;
		}, 'Failed to load the program enrollments')
	);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		savedMessage = '';
		await submission.run(async () => {
			const response = await saveEnrollment(apiFetchWithSession, practiceId, staffId, payerId, {
				providerId,
				status,
				effectiveFrom,
				revalidationDue,
				groupNpi
			});
			if (!response.ok) return await refusalErrors(response, ids);
			recordRead.set(await response.json());
			savedMessage = `${program?.name ?? 'The program'} saved.`;
		}, orServiceProblem);
	}

	async function saveSignedOn() {
		savedMessage = '';
		await certificationSubmission.run(async () => {
			const response = await saveCertification(apiFetchWithSession, practiceId, staffId, signedOn);
			if (!response.ok) return await refusalErrors(response, ids);
			recordRead.set(await response.json());
			savedMessage = 'The Certification Statement date is saved.';
		}, orServiceProblem);
	}

	const describe = (enrollment: Enrollment): string =>
		[
			STATUS_LABELS[enrollment.status],
			enrollment.providerId ? `ID ${enrollment.providerId}` : '',
			enrollment.effectiveFrom ? `from ${formatCalendarDay(enrollment.effectiveFrom)}` : '',
			enrollment.revalidationDue ? `revalidate by ${formatCalendarDay(enrollment.revalidationDue)}` : ''
		]
			.filter(Boolean)
			.join(', ');

	const backHref = $derived(
		isOwn
			? resolve('/(person)/account')
			: resolve('/practices/[practiceId]/settings/billing-setup', { practiceId: page.params.practiceId! })
	);
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={[...submission.errors, ...certificationSubmission.errors]} />
{/snippet}

{#snippet enrollmentTasks()}
	<EnrollmentTasks {practiceId} timezone={session.timezone} {staffId} />
{/snippet}

{#snippet recorded()}
	<stack-l space="var(--space-related)">
		<Heading level={2} variant="section" text={record ? `Recorded for ${record.name}` : 'Recorded'} />
		{#if savedMessage}
			<Notice variant="status" message={savedMessage} />
		{/if}
		{#if record && record.enrollments.length > 0}
			<SummaryList
				isBordered
				rows={record.enrollments.map((enrollment) => ({
					key: enrollment.payerId,
					label: enrollment.payerName,
					value: describe(enrollment)
				}))}
			/>
		{:else}
			<Text text="No enrollment recorded yet." tone="muted" />
		{/if}
	</stack-l>
{/snippet}

{#snippet enrollmentForm()}
	{#if record}
		<LabeledField id={ids.program} label="Program or plan" error={submission.errorFor(ids.program)}>
			{#snippet children({ id, describedBy, invalid })}
				<Select
					{id}
					{describedBy}
					{invalid}
					value={payerId}
					options={record.programs.map((candidate) => ({ value: candidate.payerId, label: candidate.name }))}
					onChange={(value) => choose(value)}
				/>
			{/snippet}
		</LabeledField>
		<LabeledField
			id={ids.providerId}
			label="ID with this program"
			hint="The provider ID the program gave."
			error={submission.errorFor(ids.providerId)}
		>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} value={providerId} onInput={(value) => (providerId = value)} autocomplete="off" width={20} />
			{/snippet}
		</LabeledField>
		<LabeledField id={ids.status} label="Status" error={submission.errorFor(ids.status)}>
			{#snippet children({ id, describedBy, invalid })}
				<Select
					{id}
					{describedBy}
					{invalid}
					value={status}
					options={(['applied', 'active', 'ended'] as const).map((value) => ({ value, label: STATUS_LABELS[value] }))}
					onChange={(value) => (status = value as EnrollmentStatus)}
				/>
			{/snippet}
		</LabeledField>
		<LabeledField id={ids.effectiveFrom} label="Effective date" error={submission.errorFor(ids.effectiveFrom)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="date" value={effectiveFrom} onInput={(value) => (effectiveFrom = value)} />
			{/snippet}
		</LabeledField>
		<LabeledField
			id={ids.revalidationDue}
			label="Revalidation due"
			hint="The date the program asks for revalidation by."
			error={submission.errorFor(ids.revalidationDue)}
		>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="date" value={revalidationDue} onInput={(value) => (revalidationDue = value)} />
			{/snippet}
		</LabeledField>
		{#if program?.needsGroup}
			<SummaryList rows={billerRowsFor(record)} />
		{/if}
		{#if program?.needsGroup && record.biller.billsAs === 'group'}
			<LabeledField
				id={ids.groupNpi}
				label="Group NPI"
				hint="The group's own NPI. A Claim needs it to match the billing NPI."
				error={submission.errorFor(ids.groupNpi)}
			>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput {id} {describedBy} {invalid} value={groupNpi} onInput={(value) => (groupNpi = value)} inputmode="numeric" autocomplete="off" width={10} />
				{/snippet}
			</LabeledField>
		{/if}
		<Button type="submit" label="Save enrollment" loading={submission.isSubmitting} />
	{/if}
{/snippet}

{#snippet certification()}
	{#if record}
		<Heading level={2} variant="section" text="New York Certification Statement" />
		<Text text="New York Medicaid fee-for-service asks for a new notarized statement every year." />
		<LabeledField
			id={ids.signedOn}
			label="Date signed"
			hint="If the form has an earlier “As of” date, enter that one."
			error={certificationSubmission.errorFor(ids.signedOn)}
		>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="date" value={signedOn} onInput={(value) => (signedOn = value)} />
			{/snippet}
		</LabeledField>
		{#if record.certification.dueOn}
			<Text text={`Due again ${formatCalendarDay(record.certification.dueOn)}.`} />
		{/if}
		<Button type="button" variant="secondary" label="Save date" loading={certificationSubmission.isSubmitting} onClick={saveSignedOn} />
	{/if}
{/snippet}

<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `FormPage` stacks each fieldset's content itself, so the `<form>` here owns the submit and arranges nothing. -->
<form onsubmit={save} novalidate>
	<FormPage
		title="Program enrollments"
		{backHref}
		backLabel={isOwn ? 'Your account' : 'Claims'}
		fieldsets={[
			{ content: enrollmentTasks },
			{ content: recorded },
			{ legend: 'Record or change an enrollment', content: enrollmentForm },
			...(record?.certificationRequired ? [{ content: certification }] : [])
		]}
		read={recordRead.frame('Loading the program enrollments')}
		errorSummary={submission.errors.length + certificationSubmission.errors.length > 0 ? errorSummary : undefined}
	/>
</form>
