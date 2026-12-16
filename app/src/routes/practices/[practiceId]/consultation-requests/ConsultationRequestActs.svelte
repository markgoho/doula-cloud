<script lang="ts">
	/*
	 * The two ways a waiting Consultation Request ends (#3604), beside its
	 * name on the Overview's panel and on its own page: Add as a Client, the
	 * one primary act, and Dismiss, a quiet one that opens its own step. That
	 * step names what is deleted and asks why; its red Button is the only
	 * confirmation, since nothing else stands between the press and the
	 * deletion.
	 */
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		DISMISSAL_REASONS,
		dismissConsultationRequest,
		type ConsultationRequestDetail,
		type DismissalReason
	} from '#lib/consultationRequest.js';
	import { handOffRequestToIntake, handOffToIntake } from '#lib/intakeHandoff.js';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import WarningText from '#lib/components/atoms/WarningText.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import { dismissWarning } from './requestView.js';

	interface Properties {
		practiceId: string;
		request: ConsultationRequestDetail;
		/**
		Runs once the request is dismissed and the step has closed.
		*/
		onDismissed: () => void | Promise<void>;
	}

	let { practiceId, request, onDismissed }: Properties = $props();

	const reasonName = $derived(`dismissal-reason-${request.requestId}`);
	const reasonFieldId = $derived(radioFieldId(reasonName, DISMISSAL_REASONS[0].value));

	let isDismissing = $state(false);
	let reason = $state<DismissalReason | undefined>();
	const submission = new FormSubmission();

	// The name goes over unsplit: the Staff member decides where it divides.
	function handOff(): void {
		handOffToIntake(practiceId, {
			name: request.name ?? '',
			dateOfBirth: '',
			email: request.email ?? '',
			phone: request.phone ?? '' // contact:ignore -- handed to intake as stored, which draws it with formatPhoneNumber
		});
		handOffRequestToIntake(practiceId, request.requestId);
	}

	function open(): void {
		reason = undefined;
		submission.errors = [];
		isDismissing = true;
	}

	async function dismiss(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			if (reason === undefined) {
				return [{ message: 'Choose why you are dismissing this request', targetId: reasonFieldId }];
			}
			await dismissConsultationRequest(apiFetchWithSession, practiceId, request.requestId, reason);
			isDismissing = false;
			await onDismissed();
		}, orThrownMessage);
	}
</script>

<Link href={resolve('/practices/[practiceId]/clients/new', { practiceId })} label="Add as a Client" variant="start" onClick={handOff} />
<Button label="Dismiss" variant="text" onClick={open} />

<Drawer bind:open={() => isDismissing, (value) => (isDismissing = value)} heading="Dismiss request" description={request.name}>
	{#if isDismissing}
		<stack-l space="var(--space-5)">
			<WarningText message={dismissWarning(request)} />
			{#if submission.errors.length > 0}
				<ErrorSummary errors={submission.errors} />
			{/if}
			<StackedForm onSubmit={dismiss}>
				<RadioGroup
					legend="Why are you dismissing this request?"
					name={reasonName}
					options={DISMISSAL_REASONS.map(({ value, label }) => ({ value, label }))}
					value={reason}
					onChange={(value) => (reason = value as DismissalReason)}
					error={submission.errorFor(reasonFieldId)}
				/>
				<FormActions>
					<Button type="submit" variant="destructive" label="Dismiss request" loading={submission.isSubmitting} />
					<Button label="Cancel" variant="secondary" onClick={() => (isDismissing = false)} />
				</FormActions>
			</StackedForm>
		</stack-l>
	{/if}
</Drawer>
