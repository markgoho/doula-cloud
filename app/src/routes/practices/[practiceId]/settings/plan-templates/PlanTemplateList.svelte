<script lang="ts">
	import { untrack } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { MAY_CHANGE } from '#lib/settingsSummary.js';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SetByPractice from '#lib/components/molecules/SetByPractice.svelte';
	import PracticeQuestionList, {
		type ListedQuestion
	} from '#lib/components/organisms/PracticeQuestionList.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { loadTemplate, type Field } from '#lib/planTemplate.js';
	import { isPlanType, planLabel, planTemplatesHref, planTypeFromQuery } from './planTemplatePages.js';
	import type { PracticeSession } from '../../+layout.js';

	/*
	 * The questions of one plan type (#2193), each opening in a drawer over
	 * this list at its own address (#3617). Care Plan and Birth Plan are two
	 * rows of Settings, so the plan type is the address's: `?plan=` on the
	 * list, the path on a question. A save comes back to the list's address,
	 * which says what was saved and reads the list again; the list itself
	 * stays drawn, so the place in it is kept.
	 */
	const session = $derived((page.data as { session: PracticeSession }).session);
	const canChange = $derived(MAY_CHANGE.planTemplates(session));
	const practiceId = $derived(page.params.practiceId!);

	let outcome = $state(takeOutcome(page.url));

	const planType = $derived(isPlanType(page.params.planType) ? page.params.planType : planTypeFromQuery(page.url));
	const listHref = $derived(planTemplatesHref(practiceId, planType));
	const template = new PageRead<Field[]>();

	function readFields(wanted = planType) {
		return async () => {
			const loaded = await loadTemplate(apiFetchWithSession, practiceId, wanted);
			return loaded.fields;
		};
	}

	$effect(() => {
		const wanted = planType;
		untrack(() => void template.load(readFields(wanted), 'Failed to load plan template'));
	});

	afterNavigate(({ to }) => {
		if (to === null) return;
		if (`${to.url.pathname}${to.url.search}` !== listHref) {
			outcome = undefined;
			return;
		}
		const said = takeOutcome(to.url);
		if (said === undefined) return;
		outcome = said;
		void template.refresh(readFields(), 'Failed to load plan template');
	});

	function changeHref(question: ListedQuestion): string {
		return resolve('/practices/[practiceId]/settings/plan-templates/[planType]/[questionId]', {
			practiceId,
			planType,
			questionId: question.id
		});
	}
</script>

{#snippet intro()}
	{#if !canChange}
		<SetByPractice practiceName={session.practiceName} />
	{/if}
	<Text text="Plans already filled in keep their questions" tone="muted" />
{/snippet}

{#snippet add()}
	{#if canChange}
		<Link
			href={resolve('/practices/[practiceId]/settings/plan-templates/[planType]/[questionId]', {
				practiceId,
				planType,
				questionId: 'new'
			})}
			label="Add a question"
			variant="outline"
			icon="plus"
		/>
	{/if}
{/snippet}

{#snippet list()}
	<stack-l space="var(--space-5)">
		{#if template.state.status === 'failed'}
			<Notice variant="error" message={template.state.message} />
		{/if}
		<!-- #2244: a reader the PUT refuses gets nothing to open and no add. -->
		{#if template.state.status === 'loaded'}
			<PracticeQuestionList
				questions={template.state.value}
				emptyMessage="No questions yet."
				changeHref={canChange ? changeHref : undefined}
			/>
		{/if}
	</stack-l>
{/snippet}

<FormPage title={planLabel(planType)} {intro} {outcome} titleAction={add} fieldsets={[{ content: list }]} />
