<!--
PROTOTYPE (#4304), throwaway, never merges: round two of the Help page. The
founder picked version C, with the choice of reader at the very top of every
page and kept from page to page, and version B's numbered callouts.

In the build each reader and page is an address of its own, such as
/help/contractor/on-call, and every link keeps the reader. Here both are radio
buttons, because an artifact is one file. No JavaScript.
-->
<script lang="ts">
	import { MENU, NO_CLIENT, PAGES, READERS, type HelpPage, type Reader } from './content.js';
	const files = import.meta.glob<string>('./shots/*.webp', { eager: true, query: '?url', import: 'default' });
	const slug = (name: string) => name.toLowerCase().replace(' ', '-');
	const pages = [['on-call', 'On call'], ['clients', 'Clients'], ['staff', 'Staff']] as const;
	const others = ['Overview', 'Schedule', 'Invoices', 'Contracts', 'Offers', 'Settings'];
	const all = [...pages.map(([id]) => id), ...others.map((name) => slug(name))];
	const pressed = READERS.map((r) => `.proto:has(#r-${r.id}:checked) [for="r-${r.id}"]`).join(',');
	const shown = READERS.map((r) => `.proto:has(#r-${r.id}:checked) .r-${r.id}`).join(',');
	const pageOn = all.map((id) => `.proto:has(#p-${id}:checked) .p-${id}`).join(',');
	const current = all.map((id) => `.proto:has(#p-${id}:checked) .menu [for="p-${id}"]`).join(',');
	const css = `<style>${shown}{display:block}.proto .p{display:none}${pageOn}{display:block}${pressed}{background:var(--color-primary);color:var(--color-on-primary)}${current}{background:var(--color-primary-container);font-weight:600}</style>`;
</script>

<svelte:head>
	<title>Help prototype | DoulaCloud</title>
	<meta name="robots" content="noindex" />
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- the prototype's own rules -->
	{@html css}
</svelte:head>

{#snippet say(line: string)}{#each line.split('**') as piece, i (i)}{#if i % 2}<strong>{piece}</strong>{:else}{piece}{/if}{/each}{/snippet}

{#snippet menu(reader: Reader)}
	<ul class="menu">
		{#each MENU[reader] as name (name)}<li><label for="p-{slug(name)}">{name}</label></li>{/each}
	</ul>
{/snippet}

{#snippet help(page: HelpPage, id: string, title: string)}
	<h1>{title}</h1>
	<p class="lead">{@render say(page.lead)}</p>
	{#if page.shot}
		<div class="map">
			<img src={files[`./shots/${page.shot}.webp`]} alt={page.alt} />
			{#each page.parts as part, i (part.title)}
				{#if part.at}<a class="pin" style="--x:{part.at[0]}%;--y:{part.at[1]}%" href="#{id}-{i + 1}" aria-label="{i + 1}, {part.title}">{i + 1}</a>{/if}
			{/each}
		</div>
	{/if}
	{#each page.parts as part, i (part.title)}
		<section id="{id}-{i + 1}" class:alone={!part.shot}>
			<div class="words">
				<h2><span class="n">{i + 1}</span> {part.title}</h2>
				{#each part.text as line (line)}<p>{@render say(line)}</p>{/each}
				{#if part.steps}<ol>{#each part.steps as step (step)}<li>{@render say(step)}</li>{/each}</ol>{/if}
				{#if part.missing}
					<aside>{#each part.missing as [question, answer] (question)}<p><strong>{question}</strong> {@render say(answer)}</p>{/each}</aside>
				{/if}
			</div>
			{#if part.shot}<img class="part" class:card={part.shot.startsWith('cards-e') || part.shot.startsWith('cards-c')} src={files[`./shots/${part.shot}.webp`]} alt={part.alt} />{/if}
		</section>
	{/each}
	{#if !page.absent && title !== 'Staff'}<aside><p><strong>{title === 'Clients' ? 'Clients isn’t' : 'On call isn’t'} in your menu?</strong> {NO_CLIENT[1]}</p></aside>{/if}
{/snippet}

<div class="proto">
	<div class="radios">
		{#each READERS as r (r.id)}<input type="radio" name="r" id="r-{r.id}" checked={r.id === 'owner'} aria-label={r.name} />{/each}
		{#each all as id (id)}<input type="radio" name="p" id="p-{id}" checked={id === 'on-call'} aria-label={id} />{/each}
	</div>
	<div class="frame">
		<div class="top">
			<div class="in">
				<p class="ask">Show me Help for how I work</p>
				<div class="tabs">
					{#each READERS as r (r.id)}<label for="r-{r.id}"><b>{r.name}</b><small>{r.hint}</small></label>{/each}
				</div>
			</div>
		</div>
		<div class="in body">
			<nav aria-label="Help">
				{#each READERS as r (r.id)}
					<div class="r r-{r.id}">
						<div class="side">{@render menu(r.id)}</div>
						<details class="fold"><summary>Help pages</summary>{@render menu(r.id)}</details>
					</div>
				{/each}
			</nav>
			<main>
				{#each pages as [id, title] (id)}
					<div class="p p-{id}">
						{#each READERS as r (r.id)}<article class="r r-{r.id}">{@render help(PAGES[id][r.id], `${id}-${r.id}`, title)}</article>{/each}
					</div>
				{/each}
				{#each others as name (name)}
					<div class="p p-{slug(name)}">
						{#each READERS as r (r.id)}
							<article class="r r-{r.id}"><h1>{name}</h1>
								<p class="lead">{MENU[r.id].includes(name) ? 'This page isn’t in the prototype. Try On call, Clients or Staff.' : `${name} isn’t in your menu. ${name === 'Offers' ? 'It shows up once your Practice has a second person.' : 'Contractors don’t have it. Your fee is on each Client’s card.'}`}</p>
							</article>
						{/each}
					</div>
				{/each}
			</main>
		</div>
	</div>
	<label class="phone"><input type="checkbox" id="narrow" /><span>Prototype: phone width</span></label>
</div>

<style>
	.proto { padding-block-end: 5rem; }
	.proto :global(.r) { display: none; }
	.radios { position: fixed; opacity: 0; pointer-events: none; }
	.frame { container-type: inline-size; margin-inline: auto; }
	.proto:has(#narrow:checked) .frame { max-inline-size: 320px; outline: 1px dashed var(--color-outline); }
	.in { padding-inline: max(var(--page-gutter), (100% - var(--page-wide)) / 2); }

	.top { position: sticky; z-index: 3; inset-block-start: 0; background: var(--color-surface-container-high); padding-block: var(--space-3); }
	.ask { font-size: var(--text-meta-size); color: var(--color-on-surface-variant); margin-block-end: var(--space-2); }
	.tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-2); }
	.tabs label { display: flex; flex-direction: column; gap: 0.1rem; padding: var(--space-2) var(--space-4); border-radius: var(--radius-card); background: var(--color-surface-bright); color: var(--color-on-surface); cursor: pointer; }
	.tabs b { font-weight: 600; }
	.tabs small { font-size: var(--text-meta-size); opacity: 0.85; }

	.body { display: grid; grid-template-columns: 12rem minmax(0, 1fr); gap: var(--space-10); padding-block: var(--space-8) var(--space-12); }
	.side { position: sticky; inset-block-start: 7rem; }
	.fold { display: none; }
	.menu { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 0.15rem; }
	.menu label { display: block; padding: var(--space-2) var(--space-4); border-radius: 999px; cursor: pointer; }
	.menu label:hover { text-decoration: underline; }

	article :global(> * + *) { margin-block-start: var(--space-6); }
	h1 { font-size: clamp(2rem, 1.6rem + 2cqi, 3rem); font-weight: var(--text-display-weight); line-height: 1.1; letter-spacing: -0.035em; }
	h2 { font-size: var(--text-heading-size); font-weight: var(--text-heading-weight); line-height: var(--text-heading-leading); }
	.lead { font-size: var(--text-subheading-size); line-height: 1.5; max-inline-size: 42rem; }
	img { display: block; inline-size: 100%; block-size: auto; border: 1px solid var(--color-outline-variant); border-radius: var(--radius-card); }
	.map { position: relative; }
	.pin, .n { display: inline-grid; place-items: center; inline-size: 1.9rem; block-size: 1.9rem; border-radius: 50%; background: var(--color-on-surface); color: var(--color-surface); font-size: 1rem; font-weight: 700; line-height: 1; text-decoration: none; }
	.pin { position: absolute; inset-inline-start: var(--x); inset-block-start: var(--y); translate: -50% -50%; box-shadow: 0 0 0 2px var(--color-surface); }
	section { display: flex; flex-flow: row wrap; gap: var(--space-5) var(--space-10); align-items: flex-start; padding-block-start: var(--space-6); scroll-margin-block-start: 7rem; }
	section > .words { flex: 1 1 min(100%, 20rem); display: flex; flex-direction: column; gap: var(--space-4); }
	section > .part { flex: 1 1 min(100%, 20rem); max-inline-size: 34rem; }
	section > .part.card { max-inline-size: 21rem; }
	ol { padding-inline-start: 1.4rem; list-style: decimal; }
	ol li + li { margin-block-start: var(--space-2); }
	aside { display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4) var(--space-5); border-radius: var(--radius-card); background: var(--color-primary-container); }

	@container (inline-size < 52rem) {
		.body { grid-template-columns: minmax(0, 1fr); gap: var(--space-6); padding-block-start: var(--space-4); }
		.side { display: none; }
		.fold { display: block; padding: var(--space-3) var(--space-4); border-radius: var(--radius-card); background: var(--color-surface-bright); }
		.fold summary { font-weight: 600; cursor: pointer; }
		.fold .menu { margin-block-start: var(--space-2); }
	}
	@container (inline-size < 40rem) {
		.top { position: static; }
		.tabs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.tabs label { padding: var(--space-3) var(--space-1); align-items: center; }
		.tabs b { font-size: 0.95rem; white-space: nowrap; }
		.tabs small { display: none; }
		.pin { inline-size: 1.4rem; block-size: 1.4rem; font-size: 0.8rem; }
	}
	.phone { position: fixed; z-index: 9; inset-block-end: 0.75rem; inset-inline: 0; margin-inline: auto; inline-size: fit-content; padding: 0.6rem 1rem; border-radius: 999px; background: #111; color: #fff; font-size: 0.85rem; cursor: pointer; }
	.phone input { accent-color: #fff; margin-inline-end: 0.4rem; }
</style>
