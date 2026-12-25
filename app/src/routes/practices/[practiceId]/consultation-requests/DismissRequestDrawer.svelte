<script lang="ts">
	/*
	 * Dismissing a waiting Consultation Request, in its own step (#3604): it
	 * names what is deleted, from what the request holds, and asks why. Its
	 * red Button is the only confirmation, since the warning already stands
	 * in front of it. The host places it in block flow, so the Drawer
	 * measures the room it was given and not a row of buttons.
	 */
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		DISMISSAL_REASONS,
		dismissConsultationRequest,
		type ConsultationRequestDetail,
		type DismissalReason
	} from '#lib/consultationRequest.js';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import WarningText from '#lib/components/atoms/WarningText.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import { dismissWarning } from './requestView.js';

	interface Properties {
		open: boolean;
		practiceId: string;
		request: ConsultationRequestDetail;
		/**
		Runs once the request is dismissed and the step has closed.
		*/
		onDismissed: () => void | Promise<void>;
	}

	let { open = $bindable(), practiceId, request, onDismissed }: Properties = $props();

	const reasonName = $derived(`dismissal-reason-${request.requestId}`);
	const reasonFieldId = $derived(radioFieldId(reasonName, DISMISSAL_REASONS[0].value));

	let reason = $state<DismissalReason | undefined>();
	const submission = new FormSubmission();

	$effect(() => {
		if (open) return;
		reason = undefined;
		submission.errors = [];
	});

	async function dismiss(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			if (reason === undefined) {
				return [{ message: 'Choose why you are dismissing this request', targetId: reasonFieldId }];
			}
			await dismissConsultationRequest(apiFetchWithSession, practiceId, request.requestId, reason);
			open = false;
			await onDismissed();
		}, orThrownMessage);
	}
</script>

<Drawer bind:open heading="Dismiss request" description={request.name}>
	{#if open}
		<stack-l space="var(--space-5)">
			<WarningText message={dismissWarning(request)} />
			{#if submission.errors.length > 0}
				<ErrorSummary errors={submission.errors} />
			{/if}
			<StackedForm onSubmit={dismiss} keeps="dismiss-request:{request.requestId}">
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
					<Button label="Cancel" variant="secondary" onClick={() => (open = false)} />
				</FormActions>
			</StackedForm>
		</stack-l>
	{/if}
</Drawer>
