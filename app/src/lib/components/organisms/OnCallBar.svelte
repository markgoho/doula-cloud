<script lang="ts">
	import { hueOfPerson } from '#lib/personHue.js';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import { fitLabel, fontOf, forgetMeasured } from '#lib/textFit.js';
	import {
		axisLabels,
		dayShare,
		isHole,
		segmentSpan,
		segmentWords,
		spanWords,
		stretchKeyId,
		stretchKeys,
		stretchNames,
		type BarSegment
	} from '#lib/onCallBar.js';

	/*
	 * One birth over the coming weeks: who is on call when, each Doula in
	 * her own hue, the due date as a pin, and a hole drawn dashed in orange.
	 * With one Doula the Client's hue colors it (`hueId` on each segment, set
	 * by the builder), so the bar is the Client's and not the Doula's.
	 *
	 * The drawing is its own text equivalent: an ordered list of the same
	 * segments, each with its words in full, so a screen reader hears what a
	 * sighted reader sees. A hole is a button only when a way to fill it is
	 * passed; a hole of a day or two is drawn at 44px, centered on its days,
	 * so the drawing is the target.
	 *
	 * On the On call page (#3669) a hole is worded as what pressing it does:
	 * `fillLabel` names it ("Add a Doula"), a plus leads the words, and a hole
	 * too narrow for words keeps the plus alone, named in full for a screen
	 * reader. The due date is the pin alone (`isPinOnly`), its words in the
	 * group's name and a key under the list, and a label that would sit under
	 * the pin starts after it.
	 */
	interface Properties {
		name: string;
		segments: readonly BarSegment[];
		from: string;
		to: string;
		today: string;
		isSolo?: boolean;
		due?: { day: string; label: string };
		axis?: boolean;
		onFill?: (segment: BarSegment) => void;
		fillLabel?: (segment: BarSegment) => string;
		isPinOnly?: boolean;
	}

	let { name, segments, from, to, today, isSolo = false, due, axis = false, onFill, fillLabel, isPinOnly = false }: Properties = $props();

	let laneWidth = $state(0);
	const CHARACTER_WIDTH = 9;
	const LABEL_ROOM = 12;

	const SIDES_IN_REM = 2.25;
	const PLUS = 24;
	const HIT_TARGET = 44;
	let scopeElement = $state<HTMLElement>();
	let measure = $state.raw({ font: '', sides: SIDES_IN_REM * 16, width: 0 });
	$effect(() => {
		const element = scopeElement!;
		const read = () => {
			forgetMeasured();
			measure = {
				font: fontOf(element.querySelector('.segment') ?? element),
				sides: SIDES_IN_REM * Number(getComputedStyle(document.documentElement).fontSize.replace('px', '')),
				width: laneWidth
			};
		};
		read();
		void document.fonts.ready.then(read);
	});

	const drawnWidth = (segment: BarSegment) => (segmentSpan(segment, from, to).width / 100) * laneWidth;
	const isWidened = (segment: BarSegment | undefined) => segment !== undefined && isHole(segment) && drawnWidth(segment) < HIT_TARGET;

	const isHidden = (segment: BarSegment | undefined) => segment !== undefined && !isHole(segment) && drawnWidth(segment) < HIT_TARGET / 2;
	function leanOf(index: number): 'start' | 'end' | undefined {
		if (laneWidth === 0 || !isWidened(segments[index])) return undefined;
		const isBeforeHidden = isHidden(segments[index - 1]);
		if (isBeforeHidden === isHidden(segments[index + 1])) return undefined;
		return isBeforeHidden ? 'end' : 'start';
	}
	function overhang(index: number, side: 'start' | 'end'): number {
		const segment = segments[index];
		if (!segment || !isWidened(segment)) return 0;
		const lean = leanOf(index);
		if (lean === undefined) return HIT_TARGET / 2;
		return lean === side ? HIT_TARGET - drawnWidth(segment) : 0;
	}

	function shownOf(index: number, span: { pad: number | undefined }, verb: string | undefined, said: string): string {
		const segment = segments[index]!;
		const isOnHole = isHole(segment);
		let room = drawnWidth(segment);
		room -= overhang(index - 1, 'end') + overhang(index + 1, 'start');
		if (isOnHole) room = Math.max(room, HIT_TARGET) - (verb ? PLUS : 0);
		room -= measure.sides;
		if (span.pad !== undefined) room -= (span.pad / 100) * laneWidth;
		return fitLabel(isSolo || isHole(segment) ? [verb ?? said] : stretchNames(segment, segments), room, measure.font);
	}
	const drawn = $derived(
		segments.map((segment, index) => {
			const span = spanOf(segment);
			const said = segmentWords(segment, { isSolo, to });
			const verb = onFill && isHole(segment) ? fillLabel?.(segment) : undefined;
			return { segment, span, said, verb, lean: leanOf(index), covered: overhang(index - 1, 'end'), shown: shownOf(index, span, verb, said.label) };
		})
	);
	const PATTERNS = ['striped', 'dotted', 'barred', 'checked'] as const;
	const keys = $derived.by(() => {
		if (isSolo || laneWidth === 0) return [];
		const named = new Set(drawn.filter((each) => each.shown !== '').map((each) => each.segment.start));
		let patterned = 0;
		return stretchKeys(segments, (segment) => named.has(segment.start)).map((key) => ({
			...key,
			pattern: key.isMost ? undefined : PATTERNS[patterned++ % PATTERNS.length]
		}));
	});
	const patternOf = (segment: BarSegment, shown: string) => (shown === '' ? keys.find((key) => key.id === stretchKeyId(segment))?.pattern : undefined);
	const hueOf = (hueId: string | undefined) => (hueId === undefined ? '' : hueOfPerson(hueId));
	const labels = $derived(axisLabels(from, to, today));
	const days = $derived(Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1);
	const pin = $derived(
		due && due.day >= from && due.day <= to ? (dayShare(due.day, from, to) + 0.5 / days) * 100 : undefined
	);
	const isLate = $derived(pin !== undefined && pin > 45);
	const summary = $derived(due ? `${name}, ${due.label}` : name);

	function spanOf(segment: BarSegment) {
		const { left, width } = segmentSpan(segment, from, to);
		if (isPinOnly || pin === undefined || pin <= left || pin >= left + width) return { left, width, pad: undefined };
		if (laneWidth === 0) return { left, width, pad: pin - left < 14 ? pin - left : undefined };
		const words = fillLabel && isHole(segment) ? fillLabel(segment) : segmentWords(segment, { isSolo, to }).label;
		const reach = ((words.length + 3) * CHARACTER_WIDTH + LABEL_ROOM) / laneWidth * 100;
		return { left, width, pad: pin - left < reach ? pin - left : undefined };
	}
</script>

<div class="scope" bind:clientWidth={laneWidth} bind:this={scopeElement}><div class="lane" role="group" aria-label={summary}>
	{#if axis}
		<div class="axis" aria-hidden="true">
			{#each labels as label (label.day)}
				<span style:inset-inline-start="min({label.left}%, calc(100% - 3.5rem))">{label.label}</span>
			{/each}
		</div>
	{/if}
	<div class="row" class:pin-only={isPinOnly}>
	<ol class="bed">
		{#each drawn as { segment, span, said, verb, lean, covered, shown } (segment.start)}
			<li
				class={['segment', hueOf(segment.hueId), patternOf(segment, shown), lean && `lean-${lean}`]}
				class:hole={isHole(segment)}
				class:narrow={shown === ''}
				style:--left="{span.left}%"
				style:--width="{span.width}%"
				style:--pad-start={span.pad === undefined ? (covered > 0 ? `calc(${covered}px + var(--space-3))` : undefined) : `calc(${span.pad}% + var(--space-3))`}
			>
				{#if isHole(segment) && onFill}
					<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a hole is a stretch of the drawing that is itself the target, which the Button atom's own padding, minimum size and label cannot draw -->
					<button type="button" onclick={() => onFill(segment)}>
						{#if verb}<Icon name="plus" size={16} />{/if}
						{#if shown !== ''}<span class="label" aria-hidden="true">{shown}</span>{/if}
						<span class="visually-hidden">{verb ? `${verb}, ${name}, ${spanWords(segment.start, segment.end)}` : said.text}</span>
					</button>
				{:else}
					{#if shown !== ''}<span class="label" aria-hidden="true">{shown}</span>{/if}
					<span class="visually-hidden">{said.text}</span>
				{/if}
			</li>
		{/each}
	</ol>
	{#if due}
		{#if isPinOnly}
			{#if pin !== undefined}<span class="due" style:inset-inline-start="{pin}%"></span>{/if}
		{:else if pin === undefined}
			<span class="due off"><span class="text">{due.label}</span></span>
		{:else}
			<span class="due" class:late={isLate} style:inset-inline-start="{pin}%"><span class="text">{due.label}</span></span>
		{/if}
	{/if}
	</div>
	{#if keys.length > 0}
		<ul class="keys" aria-hidden="true">
			{#each keys as key (key.id)}
				<li>
					<span class={['swatch', hueOf(key.hueId), key.pattern]}></span>
					<span class="who">{key.name} <span class="days">{#each key.days as span, index (span)}{index === 0 ? '' : ' '}<span class="span">{span}{index === key.days.length - 1 ? '' : ','}</span>{/each}</span></span>
				</li>
			{/each}
		</ul>
	{/if}
</div>
</div>

<style>
	@layer components {
		.scope {
			container: on-call-bar / inline-size;
			inline-size: 100%;
			isolation: isolate;
		}

		.lane {
			font-size: var(--text-body-size);
			min-inline-size: 0;
		}

		.row {
			position: relative;
			padding-block-start: var(--space-7);
		}

		.row.pin-only {
			padding-block-start: var(--space-6);
		}

		.axis {
			position: relative;
			block-size: var(--space-6);
			color: var(--color-on-surface-muted);
		}

		.axis span {
			position: absolute;
			white-space: nowrap;
			line-height: var(--space-6);
		}

		.axis span:nth-child(even) {
			visibility: hidden;
		}

		@container on-call-bar (min-width: 32rem) {
			.axis span:nth-child(even) {
				visibility: visible;
			}
		}

		.bed {
			position: relative;
			block-size: var(--hit-target-min);
			margin: 0;
			padding: 0;
			list-style: none;
			border-radius: var(--radius-chart);
			background-color: var(--color-surface-container);
		}

		.segment {
			inset-inline-start: var(--left);
			inline-size: var(--width);
			--segment-bg: var(--color-surface-container-highest);
			--segment-fg: var(--color-on-surface);
			position: absolute;
			inset-block: 0;
			display: flex;
			align-items: center;
			box-sizing: border-box;
			padding-inline: var(--space-3);
			padding-inline-start: var(--pad-start, var(--space-3));
			border-radius: var(--radius-chart);
			border-inline: var(--border-active) solid transparent;
			background-clip: padding-box;
			background-color: var(--segment-bg);
			color: var(--segment-fg);
			font-weight: var(--font-weight-semibold);
		}

		.segment.narrow {
			padding-inline: 0;
			border-radius: var(--radius-field);
		}

		/* A label that does not fit wraps below a zero-width first item and is clipped by the one-line box, so a stretch shows whole words or none. */
		.label {
			display: flex;
			flex-wrap: wrap;
			flex: 1 1 0;
			min-inline-size: 0;
			block-size: 1lh;
			overflow: hidden;
			white-space: nowrap;
		}

		.label::before {
			content: '';
			block-size: 1lh;
		}

		.teal {
			--segment-bg: var(--color-person-teal);
			--segment-fg: var(--color-on-person-teal);
		}

		.blue {
			--segment-bg: var(--color-person-blue);
			--segment-fg: var(--color-on-person-blue);
		}

		.green {
			--segment-bg: var(--color-person-green);
			--segment-fg: var(--color-on-person-green);
		}

		.violet {
			--segment-bg: var(--color-person-violet);
			--segment-fg: var(--color-on-person-violet);
		}

		.olive {
			--segment-bg: var(--color-person-olive);
			--segment-fg: var(--color-on-person-olive);
		}

		.striped {
			background-image: repeating-linear-gradient(-45deg, var(--segment-fg) 0 var(--border-active), transparent var(--border-active) calc(3 * var(--border-active)));
		}

		.dotted {
			background-image: radial-gradient(circle, var(--segment-fg) var(--border-active), transparent calc(1.25 * var(--border-active)));
			background-size: 100% calc(4 * var(--border-active));
		}

		.barred {
			background-image: repeating-linear-gradient(var(--segment-fg) 0 var(--border-active), transparent var(--border-active) calc(4 * var(--border-active)));
		}

		.checked {
			background-image: repeating-linear-gradient(var(--segment-fg) 0 calc(3 * var(--border-active)), transparent calc(3 * var(--border-active)) calc(6 * var(--border-active)));
		}

		.keys {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-5);
			margin: var(--space-2) 0 0;
			padding: 0;
			list-style: none;
			line-height: var(--text-label-leading);
		}

		.keys li {
			display: flex;
			gap: var(--space-2);
			min-inline-size: 0;
		}

		.swatch {
			flex: none;
			inline-size: var(--space-4);
			block-size: 1lh;
			border-radius: var(--space-1);
			background-color: var(--segment-bg);
		}

		.who {
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.days {
			color: var(--color-on-surface-variant);
		}

		.span {
			white-space: nowrap;
		}

		/* A day or two of a hole is drawn at the width of a finger, centered on its days: the drawing is the target. */
		.hole {
			inline-size: max(var(--width), var(--hit-target-min));
			inset-inline-start: max(0%, min(calc(var(--left) + (var(--width) - max(var(--width), var(--hit-target-min))) / 2), calc(100% - max(var(--width), var(--hit-target-min)))));
			z-index: 1;
			border-inline: 0;
			--segment-bg: var(--color-warning-container);
			--segment-fg: var(--color-warning);
			outline: var(--border-active) dashed var(--color-warning);
			outline-offset: calc(-1 * var(--border-active));
		}

		.hole button {
			position: relative;
			display: flex;
			align-items: center;
			inline-size: 100%;
			block-size: 100%;
			margin: 0;
			padding: 0;
			border: 0;
			border-radius: inherit;
			background: none;
			color: inherit;
			font: inherit;
			text-align: start;
			cursor: pointer;
		}

		/* Beside a stretch the target would hide, it reaches the other way. */
		.hole.lean-end {
			inset-inline-start: min(var(--left), calc(100% - var(--hit-target-min)));
		}

		.hole.lean-start {
			inset-inline-start: max(0%, calc(var(--left) + var(--width) - var(--hit-target-min)));
		}

		.hole.narrow button {
			justify-content: center;
		}

		.hole button :global(svg) {
			flex: none;
			margin-inline-end: var(--space-2);
		}

		.hole.narrow button :global(svg) {
			margin-inline-end: 0;
		}

		.hole button:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.due {
			position: absolute;
			inset-block: 0;
			inline-size: 0;
			pointer-events: none;
		}

		.due::before {
			content: '';
			position: absolute;
			inset-block: var(--space-4) var(--hit-target-min);
			inset-inline-start: calc(-1 * var(--border-active) / 2);
			inline-size: var(--border-active);
			background-color: var(--color-on-surface);
		}

		.due::after {
			content: '';
			position: absolute;
			inset-block-start: var(--space-2);
			inset-inline-start: calc(-1 * var(--space-1));
			inline-size: calc(2 * var(--space-1));
			block-size: calc(2 * var(--space-1));
			border-radius: 50%;
			background-color: var(--color-on-surface);
		}

		.due .text {
			position: absolute;
			inset-block-start: 0;
			inset-inline-start: var(--space-3);
			line-height: var(--space-6);
			font-weight: var(--font-weight-semibold);
			white-space: nowrap;
		}

		.due.late .text {
			inset-inline-start: auto;
			inset-inline-end: var(--space-3);
		}

		.row.pin-only .due::before {
			inset-block: var(--space-1) auto;
			block-size: calc(var(--space-6) - var(--space-1));
		}

		.row.pin-only .due::after {
			inset-block-start: 0;
		}

		.due.off {
			inset-inline-end: 0;
			inset-inline-start: auto;
		}

		.due.off .text {
			inset-inline-start: auto;
			inset-inline-end: 0;
			font-weight: var(--font-weight-normal);
			color: var(--color-on-surface-muted);
		}

		.due.off::before,
		.due.off::after {
			display: none;
		}
	}
</style>
