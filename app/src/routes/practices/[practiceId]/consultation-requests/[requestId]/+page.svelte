<script lang="ts">
	/*
	 * One Consultation Request (#3177): who asked, how to reach them, what
	 * they wrote, and, while it waits, the two ways out -- add the person
	 * as a Client, or dismiss the request with a reason. A decided request
	 * keeps its page, because "who added it, and when" is answered here.
	 *
	 * The message is a stranger's text. It is printed as plain text with
	 * its own line breaks and is never linkified or read as markup.
	 *
	 * Dismissing deletes every detail at once, so the page says so before
	 * the press, in the words the Privacy Policy uses. The press itself is
	 * the confirmation: the reason question is the only step in front of it.
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatInstant } from '#lib/dates.js';
	import { formatPhoneNumber } from '#lib/contactDetails.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import {
		DISMISSAL_REASONS,
		dismissConsultationRequest,
		dismissalReasonLabel,
		loadConsultationRequest,
		type ConsultationRequestDetail,
		type DismissalReason
	} from '#lib/consultationRequest.js';
	import { handOffToIntake, handOffRequestToIntake } from '#lib/intakeHandoff.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';

	const reasonName = 'consultation-request-dismissal-reason';
	const reasonFieldId = radioFieldId(reasonName, DISMISSAL_REASONS[0].value);

	const detailRead = new PageRead<ConsultationRequestDetail>();
	const detail = $derived(detailRead.value);
	let reason = $state<DismissalReason | undefined>();
	const submission = new FormSubmission();

	const practiceId = $derived(page.params.practiceId!);

	function when(instant: string): string {
		return formatInstant(instant, practiceTimeZone());
	}

	function facts(request: ConsultationRequestDetail): { label: string; value: string }[] {
		const rows: { label: string; value: string }[] = [];
		if (request.name !== undefined) rows.push({ label: 'Name', value: request.name });
		if (request.email !== undefined) rows.push({ label: 'Email', value: request.email });
		if (request.phone !== undefined) rows.push({ label: 'Phone', value: formatPhoneNumber(request.phone) }); // contact:ignore -- drawn by formatPhoneNumber
		rows.push({ label: 'Received', value: when(request.receivedAt) });
		const decided = (verb: string) => ({
			label: 'Status',
			value: `${verb} by ${request.decidedByName} on ${when(request.decidedAt!)}`
		});
		switch (request.state) {
			case 'waiting': {
				if (request.deleteOn) rows.push({ label: 'Deleted on', value: when(request.deleteOn) });
				break;
			}
			case 'added': {
				rows.push(decided('Added as a Client'));
				break;
			}
			case 'dismissed': {
				rows.push(decided('Dismissed'), {
					label: 'Reason',
					value: dismissalReasonLabel(request.dismissalReason!)
				});
				break;
			}
			case 'expired': {
				rows.push(decided('Deleted'));
				break;
			}
		}
		return rows;
	}

	function clientHref(clientId: string): string {
		return resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId });
	}

	function inboxHref(): string {
		return resolve('/practices/[practiceId]/consultation-requests', { practiceId });
	}

	function addHref(): string {
		return resolve('/practices/[practiceId]/clients/new', { practiceId });
	}

	// The name goes over unsplit: the Staff member decides where it divides.
	function handOffRequest(): void {
		const request = detail!;
		handOffToIntake(practiceId, {
			name: request.name ?? '',
			dateOfBirth: '',
			email: request.email ?? '',
			phone: request.phone ?? '' // contact:ignore -- handed to intake as stored, which draws it with formatPhoneNumber
		});
		handOffRequestToIntake(practiceId, request.requestId);
	}

	onMount(async () => {
		await detailRead.load(
			() => loadConsultationRequest(apiFetchWithSession, practiceId, page.params.requestId!),
			'Failed to load the consultation request'
		);
	});

	async function handleDismiss(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			if (reason === undefined) {
				return [{ message: 'Choose why you are dismissing this request', targetId: reasonFieldId }];
			}
			await dismissConsultationRequest(apiFetchWithSession, practiceId, page.params.requestId!, reason);
			await gotoWithOutcome(inboxHref(), 'Request dismissed. Its details are deleted.');
		}, orThrownMessage);
	}
</script>

{#snippet summary()}
	{#if detail}
		<stack-l space="var(--space-4)">
			<SummaryList rows={facts(detail)} />
			{#if detail.clientId}
				<Link href={clientHref(detail.clientId)} label="Open the Client's record" />
			{/if}
		</stack-l>
	{/if}
{/snippet}

{#snippet messageSection()}
	<p class="message">{detail!.message}</p>
{/snippet}

{#snippet actSection()}
	<stack-l space="var(--space-5)">
		<stack-l space="var(--space-3)">
			<Text text="Adding the request as a Client keeps the message and deletes the rest of what it holds." />
			<Link href={addHref()} label="Add as a Client" onClick={handOffRequest} />
		</stack-l>
		<div class="dismiss">
			<stack-l space="var(--space-3)">
				<Text text="Dismissing deletes the name, email, phone and message now. This cannot be undone." />
				{#if submission.errors.length > 0}
					<ErrorSummary errors={submission.errors} />
				{/if}
				<StackedForm onSubmit={handleDismiss}>
					<RadioGroup
						legend="Why are you dismissing this request?"
						name={reasonName}
						options={DISMISSAL_REASONS.map(({ value, label }) => ({ value, label }))}
						value={reason}
						onChange={(value) => (reason = value as DismissalReason)}
						error={submission.errorFor(reasonFieldId)}
					/>
					<Button
						type="submit"
						variant="destructive"
						label="Dismiss request"
						loading={submission.isSubmitting}
					/>
				</StackedForm>
			</stack-l>
		</div>
	</stack-l>
{/snippet}

<RecordDetail
	title={detail?.name ? `Consultation request from ${detail.name}` : 'Consultation request'}
	summary={detail ? summary : undefined}
	sections={detail
		? [
				...(detail.message ? [{ heading: 'Message', content: messageSection }] : []),
				...(detail.state === 'waiting'
					? [{ heading: 'What to do with it', content: actSection }]
					: [])
			]
		: []}
	read={detailRead.frame('Loading the consultation request')}
/>

<style>
	@layer components {
		.message {
			max-inline-size: calc(65 * var(--digit-width));
			white-space: pre-wrap;
			overflow-wrap: anywhere;
		}
		.dismiss {
			max-inline-size: var(--form-max);
		}
	}
</style>
