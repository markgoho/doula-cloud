<script lang="ts">
	/*
	 * The two ways a waiting Consultation Request ends (#3604), beside its
	 * name on the Overview's panel and on its own page: Add as a Client, the
	 * one primary act, and Dismiss, a quiet one that opens its own step
	 * (`DismissRequestDrawer`, which the page places in its own flow).
	 */
	import { resolve } from '$app/paths';
	import type { ConsultationRequestDetail } from '#lib/consultationRequest.js';
	import { handOffRequestToIntake, handOffToIntake } from '#lib/intakeHandoff.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';

	interface Properties {
		practiceId: string;
		request: ConsultationRequestDetail;
		onDismiss: () => void;
	}

	let { practiceId, request, onDismiss }: Properties = $props();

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
</script>

<Link href={resolve('/practices/[practiceId]/clients/new', { practiceId })} label="Add as a Client" variant="start" onClick={handOff} />
<Button label="Dismiss" variant="text" onClick={onDismiss} />
