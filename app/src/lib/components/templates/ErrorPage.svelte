<script lang="ts">
	/*
	 * Archetype for the page nobody wrote (#471): a `+error.svelte` renders
	 * this instead of falling through to SvelteKit's default. GOV.UK's three
	 * patterns -- page not found, there is a problem with the service,
	 * service unavailable -- plus the refusals a 403 can be.
	 * Each `kind` answers the one thing GOV.UK says the person actually
	 * needs: whether trying again will help.
	 *
	 * Four kinds are a 403, one per code in `apierr.ForbiddenCodes`
	 * (#918). `refused` is ADR-0008's read gate and the fallback for a
	 * refusal that names no reason: nothing will change, because a role
	 * is not something the reader can go and alter. `practiceLocked` is
	 * a fact about the Practice and says who can undo it, since telling
	 * a Practice Owner her own role is the problem would be false.
	 * `secondFactor` and `actSecondFactor` are the refusals here a reader
	 * can clear herself, so they do not end by saying trying again is
	 * pointless -- they link to the step, which comes back to this page (#1784).
	 * The first shuts the whole Practice; the second only one act (#1532).
	 *
	 * No chrome here, per ADR-0018 -- the nearest `+layout.svelte` above the
	 * failure renders it. This owns only the gutter, the max-width, and the
	 * copy.
	 *
	 * A page met in place of one of these, whose words the route writes,
	 * passes `title` and `body` instead of `kind` (#2710): the contractor's
	 * "Your work has ended" is the first. Same frame, same way out.
	 */
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import { page } from '#lib/appState.svelte.js';
	import { withReturnTo } from '#lib/returnTo.js';
	import type { ErrorKind } from '#lib/errorPage.js';

	type Properties = {
		wayOutHref: string;
		wayOutLabel: string;
	} & (
		| { kind: ErrorKind; title?: never; body?: never }
		| { kind?: never; title: string; body: Snippet }
	);

	let { kind, title, body, wayOutHref, wayOutLabel }: Properties = $props();

	const copyByKind: Record<ErrorKind, { title: string; body: string }> = {
		notFound: {
			title: 'Page not found',
			body: 'Check the web address is correct, or the page may have been removed. Trying again will not change that.'
		},
		refused: {
			title: 'You cannot view this',
			body: 'Your role does not have permission to see this. Trying again will not change that.'
		},
		practiceLocked: {
			title: 'This Practice is locked',
			body: 'Somebody has started deleting this Practice, so its screens are closed. A Practice Owner can restore it, or the deletion finishes on its own.'
		},
		secondFactor: {
			title: 'This Practice needs two-factor authentication',
			body: "Its screens open once you've set it up. You'll come back to this page."
		},
		actSecondFactor: {
			title: 'This needs two-factor authentication',
			body: "The rest of this Practice is open to you. Once you've set it up, you'll come back to this page."
		},
		unavailable: {
			title: 'DoulaCloud is unavailable',
			body: 'This is planned, and does not mean anything went wrong. Try again shortly.'
		},
		// The read never reached the service (ADR-0059): no "You are offline".
		unreachable: {
			title: 'We could not reach the service',
			body: 'Check your connection and try again.'
		},
		problem: {
			title: 'Sorry, there is a problem',
			body: 'Something went wrong on our end, not because of anything you did. Try again in a few minutes.'
		}
	};

	const copy = $derived(kind ? copyByKind[kind] : undefined);
	const enrollHref = $derived(
		kind === 'secondFactor' || kind === 'actSecondFactor'
			? withReturnTo(resolve('/(signed-out)/mfa/enroll'), `${page.url.pathname}${page.url.search}`)
			: undefined
	);
	const heading = $derived(copy ? copy.title : title!);
</script>

<PageTitle page={heading} />

<container-l>
	<!-- A heading, a sentence and a way out: all prose, so the frame takes
	     --measure and nothing else (#541). -->
	<center-l max="var(--measure)" gutters="var(--page-gutter)">
		<stack-l space="var(--space-4)">
			<Heading level={1} variant="page" text={heading} />
			{#if copy}
				<Text text={copy.body} />
			{:else}
				{@render body?.()}
			{/if}
			{#if enrollHref}
				<Link href={enrollHref} label="Set up two-factor authentication" variant="primary" />
			{/if}
			<Link href={wayOutHref} label={wayOutLabel} variant="primary" />
		</stack-l>
	</center-l>
</container-l>

<style>
	@layer components {
		container-l {
			padding-block: var(--page-top, var(--space-8)) var(--space-8);
		}

		/* Starts at the page gutter, never centered (#3440). */
		center-l {
			margin-inline: 0;
		}
	}
</style>
