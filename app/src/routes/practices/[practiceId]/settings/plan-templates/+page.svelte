<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { MAY_CHANGE } from '#lib/settingsSummary.js';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import PracticeQuestionList, {
		type ListedQuestion
	} from '#lib/components/organisms/PracticeQuestionList.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { loadTemplate, type Field } from '#lib/planTemplate.js';
	import { planLabel, planTypeFromQuery } from './planTemplatePages.js';
	import type { PracticeSession } from '../../+layout.js';

	/*
	 * #2193 (MO-G12): GOV.UK's "Add another" list. The questions of one plan
	 * type are a Summary list, a row each with a Change that opens the
	 * question on its own page, and one "Add a question" that asks the kind
	 * of answer first. Each question's page saves the template and comes
	 * back here, so this screen has no Save of its own: what the save did is
	 * said here, before the heading, focused on arrival (`outcome`, #1710).
	 *
	 * Care Plan and Birth Plan are two rows of Settings (#3617), so the plan
	 * type is the address's (`?plan=birth_plan`), and a question's Back and
	 * its save land on the row it was opened from.
	 */
	const session = $derived((page.data as { session: PracticeSession }).session);
	const canChange = $derived(MAY_CHANGE.planTemplates(session));
	const practiceId = $derived(page.params.practiceId!);

	const outcome = takeOutcome(page.url);

	const planType = $derived(planTypeFromQuery(page.url));
	const template = new PageRead<Field[]>();

	$effect(() => {
		const wanted = planType;
		untrack(
			() =>
				void template.load(async () => {
					const loaded = await loadTemplate(apiFetchWithSession, practiceId, wanted);
					return loaded.fields;
				}, 'Failed to load plan template')
		);
	});

	function changeHref(question: ListedQuestion): string {
		return resolve('/practices/[practiceId]/settings/plan-templates/[planType]/[questionId]', {
			practiceId,
			planType,
			questionId: question.id
		});
	}

	const addHref = $derived(
		resolve('/practices/[practiceId]/settings/plan-templates/[planType]/kind', { practiceId, planType })
	);
</script>

{#snippet intro()}
	<Text text="Plans already filled in keep their questions." />
{/snippet}

{#snippet list()}
	<stack-l space="var(--space-5)">
		{#if template.state.status === 'failed'}
			<Notice variant="error" message={template.state.message} />
		{/if}
		<!-- #2244: the PUT is OwnerOnly (#1407). Anyone else reads the
			questions, with no Change and no add, and is told why. -->
		{#if !canChange}
			<Notice variant="info" message="Only a Practice Owner can change these questions." />
		{/if}
		{#if template.state.status === 'loaded'}
			<PracticeQuestionList
				questions={template.state.value}
				emptyMessage="No questions yet."
				changeHref={canChange ? changeHref : undefined}
				addHref={canChange ? addHref : undefined}
			/>
		{/if}
	</stack-l>
{/snippet}

<FormPage title={planLabel(planType)} {intro} {outcome} fieldsets={[{ content: list }]} />
