<script lang="ts">
	import { untrack } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { settingHelpHref } from '#lib/helpPage.js';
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
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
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

	const titleLine = $derived.by(() => {
		if (planType === 'birth_plan') return canChange ? 'Your Clients can read and print it.' : 'Clients can read and print it.';
		return canChange ? "For your Staff. Clients don't see it." : "Clients don't see it.";
	});

	const helpText = $derived(
		planType === 'birth_plan'
			? 'A Birth Plan says what the Client wants for labor and birth. Your Staff fill it in, and the Client can hand it to the hospital. These are the questions on every new one.'
			: "A Care Plan is your Practice's own notes on how you'll support a Client. These are the questions on every new one."
	);

	function readFields(wanted = planType) {
		return async () => {
			const loaded = await loadTemplate(apiFetchWithSession, practiceId, wanted);
			return loaded.fields;
		};
	}

	$effect(() => {
		const wanted = planType;
		untrack(() => void template.load(readFields(wanted), "We couldn't load the plan template."));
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
		void template.refresh(readFields(), "We couldn't load the plan template.");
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
	<Text text={titleLine} tone="muted" />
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
			{#if canChange}
				<div><Link href="{resolve('/practices/[practiceId]/settings/plan-templates/[planType]/[questionId]', { practiceId, planType, questionId: 'new' })}?kind=section_header" label="Add a heading" /></div>
			{/if}
		{/if}
	</stack-l>
{/snippet}

{#snippet help()}
	<SettingHelp name="the {planLabel(planType)}" text={helpText} href={settingHelpHref(planType === 'birth_plan' ? 'birth-plan' : 'care-plan', session)} />
{/snippet}

<FormPage {help} title={planLabel(planType)} {intro} {outcome} titleAction={add} fieldsets={[{ content: list }]} />
