<script lang="ts">
	/*
	 * A Client's details journey, as a sequence of routes (#1610,
	 * ADR-0017's amendment of 2026-10-02).
	 *
	 * Every step needs the same three facts -- her record on file, the
	 * Practice's own name and its Client Field Template -- because each
	 * page starts from the value on file and the journey's length is
	 * derived from the template. Reading them once here, and showing the
	 * skeleton once here, is what stops a reader four questions in from
	 * meeting a loading state on every navigation (ADR-0020). The same
	 * shape as `clients/new/+layout.svelte`.
	 *
	 * ## Who is refused, and where
	 *
	 * `edit.go` is what refuses: an erased Client, a merged Client, and a
	 * Client a contractor Doula is not attached to (`CanAccessClient`,
	 * whose read answers 404 to her). This layout only keeps a reader from
	 * typing answers the save would refuse: a merged record goes to the
	 * record it became, an erased one says why nothing can be added, and a
	 * record she cannot read is the read's own refusal.
	 *
	 * It also draws the save's one dialog (#2048), the name-substitution
	 * question `detailsSave` opens from whichever page saved.
	 */
	import { portalEnd } from '#lib/portalEndConsent.svelte.js';
	import { untrack, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { fullName } from '#lib/personName.js';
	import { clientDetails } from '#lib/clientDetailsFlow.svelte.js';
	import { isErased, isLive } from '#lib/clientStanding.js';
	import { intakeFlow } from '#lib/intakeFlow.svelte.js';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { bothReads, LOADED_PAGE, pageReadState } from '#lib/pageRead.svelte.js';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import FailedRead from '../../../FailedRead.svelte';
	import JourneyReadFailed from '../../questions/JourneyReadFailed.svelte';
	import { returnHref } from './details.js';
	import { detailsSave } from './detailsSave.svelte.js';

	let { children }: { children: Snippet } = $props();

	const practiceId = $derived(page.params.practiceId ?? '');
	const clientId = $derived(page.params.clientId ?? '');
	const record = $derived(clientDetails.record);
	// The journey's two reads as one: the first failure wins, and it is
	// loaded only once both are.
	const read = $derived(bothReads(clientDetails.read.state, intakeFlow.read.state));
	const isErasedRecord = $derived(read.status === 'loaded' && isErased(record));
	// The frame, when the journey is not drawn: an erased record is a page
	// of its own, and a merged one is loaded but on its way to the record
	// it became, so it is held as loading until that navigation lands.
	const frame = $derived(
		isErasedRecord
			? LOADED_PAGE
			: pageReadState(read.status === 'loaded' ? { status: 'loading' } : read, 'Loading the questions to ask')
	);

	/*
	 * `untrack`, because each `load` reads its own state to decide whether
	 * it has anything to do. The Practice and the Client are the only
	 * things this should react to.
	 */
	function readAgain(ids: { practiceId: string; clientId: string }) {
		void clientDetails.load(apiFetchWithSession, ids.practiceId, ids.clientId);
		void intakeFlow.load(apiFetchWithSession, ids.practiceId);
	}

	$effect(() => {
		const ids = { practiceId, clientId };
		untrack(() => readAgain(ids));
	});

	// A dialog never scrolls (ADR-0077), so the names stop at three.
	const MOST_NAMES_SAID = 3;
	const matchNames = $derived.by(() => {
		const names = detailsSave.matches.map((match) => fullName(match));
		if (names.length <= MOST_NAMES_SAID) return names.join(', ');
		return `${names.slice(0, MOST_NAMES_SAID).join(', ')} and ${names.length - MOST_NAMES_SAID} more`;
	});

	// A tombstoned row is redirected, never asked about (ADR-0017's
	// amendment): its record is the one it was merged into.
	$effect(() => {
		const survivor = clientDetails.survivor;
		if (survivor) {
			void goto(resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId: survivor }));
		}
	});
</script>

{#snippet erased()}
	<stack-l space="var(--space-4)">
		<Notice
			variant="info"
			message="This Client's data was erased on request, so no details can be added."
		/>
		<Link
			href={resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId })}
			label="Back to the Client's record"
		/>
	</stack-l>
{/snippet}

{#if read.status === 'loaded' && isLive(record)}
	{@render children()}
{:else if read.status === 'failed' && clientDetails.isMissing}
	<FailedRead kind="notFound" />
{:else if read.status === 'failed'}
	<JourneyReadFailed
		title="Client details"
		message={read.message}
		recordHref={returnHref(practiceId, clientId, clientDetails.engagementId)}
		onRetry={() => readAgain({ practiceId, clientId })}
	/>
{:else}
	<FormPage
		title="Client details"
		read={frame}
		fieldsets={[{ content: erased }]}
	/>
{/if}

<ConfirmDialog
	bind:open={portalEnd.open}
	title="End portal access?"
	consequence={portalEnd.message}
	confirmLabel="Save and end portal access"
	onConfirm={() => portalEnd.confirm()}
/>

<!-- Gate one of the journey's save (`detailsSave.svelte.ts`): drawn here
     once, because the check page and a question opened from her record
     both save. -->
<ConfirmDialog
	bind:open={detailsSave.isConflictOpen}
	title="Possible duplicate Client"
	consequence={`This name exactly matches an existing Client at this Practice: ${matchNames}. Saving keeps this as its own separate record. Nothing is joined.`}
	confirmLabel="Yes, a different person"
	error={detailsSave.overrideError}
	onConfirm={() => detailsSave.confirmOverride()}
	onCancel={() => detailsSave.cancel()}
/>
