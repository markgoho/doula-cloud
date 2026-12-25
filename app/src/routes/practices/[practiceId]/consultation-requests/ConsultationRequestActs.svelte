<script lang="ts">
	/*
	 * What a Staff member does with a waiting Consultation Request (#3604,
	 * #3608), beside its name on the Overview's panel and on its own page:
	 * Add as a Client, the one primary act; one press that records a reply, or
	 * takes it back; and Dismiss, a quiet one that opens its own step
	 * (`DismissRequestDrawer`, which the page places in its own flow). A
	 * refusal, such as another Staff member having replied first, is said
	 * under the buttons.
	 */
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		replyToConsultationRequest,
		undoConsultationRequestReply,
		type ConsultationRequestDetail
	} from '#lib/consultationRequest.js';
	import { RefusalError } from '#lib/formErrors.js';
	import { handOffRequestToIntake, handOffToIntake } from '#lib/intakeHandoff.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import { replyLabel } from './requestView.js';

	interface Properties {
		practiceId: string;
		request: ConsultationRequestDetail;
		onDismiss: () => void;
		/**
		Runs once the reply is recorded or taken back, with the words that say which, and when another Staff member had already replied, with the refusal that names them: the request is replied to either way.
		*/
		onReplyChanged: (message: string) => void | Promise<void>;
	}

	let { practiceId, request, onDismiss, onReplyChanged }: Properties = $props();

	let isChangingReply = $state(false);
	let refusal = $state('');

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

	async function changeReply(): Promise<void> {
		isChangingReply = true;
		refusal = '';
		const isTakingBack = request.repliedAt !== undefined;
		try {
			await (isTakingBack ? undoConsultationRequestReply : replyToConsultationRequest)(
				apiFetchWithSession,
				practiceId,
				request.requestId
			);
			await onReplyChanged(isTakingBack ? 'Mark removed' : 'Marked as replied');
		} catch (error_) {
			refusal = error_ instanceof Error ? error_.message : "We couldn't save that. Try again.";
			if (error_ instanceof RefusalError && error_.details?.repliedByName) await onReplyChanged(refusal);
		} finally {
			isChangingReply = false;
		}
	}
</script>

<Link href={resolve('/practices/[practiceId]/clients/new', { practiceId })} label="Add as a Client" variant="start" onClick={handOff} />
<Button label={replyLabel(request)} variant="secondary" loading={isChangingReply} onClick={changeReply} />
<Button label="Dismiss" variant="text" onClick={onDismiss} />
{#if refusal}<div class="refusal"><Notice variant="error" message={refusal} /></div>{/if}

<style>
	@layer components {
		.refusal {
			flex-basis: 100%;
		}
	}
</style>
