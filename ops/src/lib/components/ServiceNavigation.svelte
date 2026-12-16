<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import { resolve } from '$app/paths';
	import type { FormError } from '../authRefusal.ts';
	import { endSession, SERVICE_PROBLEM, type Operator } from '../session.ts';

	let {
		operator,
		pathname,
		onsignedout,
		signOut = endSession
	}: {
		operator: Operator | undefined;
		pathname: string;
		onsignedout: () => void | Promise<void>;
		signOut?: () => Promise<void>;
	} = $props();

	const sections = [
		{ label: 'Practices', href: resolve('/practices/(browse)') },
		{ label: 'Monthly Credits', href: resolve('/credits') },
		{ label: 'Unit cost', href: resolve('/costs') },
		{ label: 'Feedback', href: resolve('/feedback') },
		{ label: 'Reset two-factor authentication', href: resolve('/staff') },
		{ label: 'Signup allowlist', href: resolve('/signup-allowlist') },
		{ label: 'Signup gate', href: resolve('/signup-gate') },
		{ label: 'Legal versions', href: resolve('/legal-versions') },
		{ label: 'System', href: resolve('/system') },
		{ label: 'Operator log', href: resolve('/operator-log') }
	];

	let errors = $state<FormError[]>([]);
	let isSigningOut = $state(false);

	function isCurrent(href: string): boolean {
		return pathname === href || pathname.startsWith(`${href}/`);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		isSigningOut = true;
		try {
			await signOut();
			errors = [];
			await onsignedout();
		} catch {
			errors = [{ message: SERVICE_PROBLEM }];
		} finally {
			isSigningOut = false;
		}
	}
</script>

<header>
	<div class="top">
		{#if operator}
			<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- replaced in the ops two-layer work -->
			<a class="service" href={resolve('/')}>DoulaCloud <span class="kind">operations</span></a>
			<Button label="Menu" variant="secondary" size="sm" popoverTarget="operations-menu" />
		{:else}
			<p class="service">DoulaCloud <span class="kind">operations</span></p>
		{/if}
	</div>
	{#if operator}
		<div id="operations-menu" class="menu" popover="auto">
			<nav aria-label="Operations">
				<ul role="list">
					{#each sections as section (section.href)}
						<li>
							<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- replaced in the ops two-layer work -->
							<a href={section.href} aria-current={isCurrent(section.href) ? 'page' : undefined}>{section.label}</a>
						</li>
					{/each}
				</ul>
			</nav>
			<form class="account" onsubmit={submit}>
				<p class="who">{operator.name}</p>
				<Button label="Sign out" type="submit" variant="secondary" size="sm" loading={isSigningOut} />
			</form>
		</div>
		{#if errors.length > 0}
			<div class="errors"><ErrorSummary {errors} /></div>
		{/if}
	{/if}
</header>

<style>
	@layer components {
		header {
			display: flex;
			flex-direction: column;
			gap: var(--space-6);
			min-inline-size: 0;
			padding: var(--space-6) var(--space-3) var(--space-4);
		}

		.top {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-3);
			padding-inline: var(--space-3);
		}

		.service {
			margin: 0;
			font-size: var(--text-subheading-size);
			font-weight: var(--text-subheading-weight);
			letter-spacing: var(--text-subheading-tracking);
			line-height: var(--text-subheading-leading);
			color: var(--color-on-surface);
			text-decoration: none;
		}

		a.service:hover {
			color: var(--color-on-surface);
		}

		.kind {
			display: block;
			font-size: var(--text-body-size);
			font-weight: var(--font-weight-normal);
			letter-spacing: 0;
			color: var(--color-on-surface-muted);
		}

		.top :global(button) {
			display: none;
		}

		.menu {
			position: static;
			inset: auto;
			display: flex;
			flex-direction: column;
			flex: 1;
			gap: var(--space-6);
			inline-size: auto;
			block-size: auto;
			margin: 0;
			padding: 0;
			border: 0;
			color: inherit;
			background: none;
			overflow: visible;
		}

		ul {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		nav a {
			display: flex;
			align-items: center;
			min-block-size: var(--hit-target-min);
			padding: var(--space-1) var(--space-4);
			border-radius: var(--radius-pill);
			color: var(--color-on-surface-muted);
			font-weight: var(--font-weight-medium);
			line-height: var(--text-label-leading);
			text-decoration: none;
		}

		nav a:hover {
			color: var(--color-on-surface);
			background-color: var(--color-surface-container-high);
		}

		nav a[aria-current='page'] {
			color: var(--color-on-primary-container);
			background-color: var(--color-primary-container);
			font-weight: var(--font-weight-semibold);
		}

		.account {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			gap: var(--space-2);
			margin-block-start: auto;
			padding-inline: var(--space-3);
		}

		.who {
			margin: 0;
			font-weight: var(--font-weight-semibold);
			overflow-wrap: anywhere;
		}

		.errors {
			padding-inline: var(--space-3);
		}

		a:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		@container shell (width < 48rem) {
			header {
				gap: 0;
				padding-block: var(--space-3);
			}

			.top :global(button) {
				display: inline-flex;
			}

			.menu {
				position: fixed;
				inset: var(--space-3) var(--space-3) auto;
				gap: var(--space-4);
				max-block-size: calc(100dvh - 2 * var(--space-3));
				padding: var(--space-4);
				border-radius: var(--radius-card);
				background-color: var(--color-surface-bright);
				box-shadow: 0 var(--space-2) var(--space-8) color-mix(in oklch, var(--color-on-surface) 20%, transparent);
				overflow-y: auto;
			}

			.menu:not(:popover-open) {
				display: none;
			}
		}
	}
</style>
