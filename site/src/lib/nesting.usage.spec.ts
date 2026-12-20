import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse, type AST } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';

/*
 * An element whose only child is a layout primitive is one element too
 * many: the element carries the primitive's class instead (ADR-0003,
 * amended 2026-12-12). `<section><stack-l>…</stack-l></section>` is
 * `<section class="stack-l">…</section>`.
 *
 * `nesting:ignore` and a reason, in a comment inside the element, is the
 * deliberate override.
 */
const PRIMITIVES = new Set(['stack-l', 'center-l', 'cluster-l']);
const IGNORE = 'nesting:ignore';

const sourceRoot = fileURLToPath(new URL('../', import.meta.url));

type Node = AST.Fragment['nodes'][number];

function offenses(file: string): string[] {
	const found: string[] = [];
	const visit = (value: unknown): void => {
		if (Array.isArray(value)) {
			for (const item of value) visit(item);
			return;
		}
		if (value === null || typeof value !== 'object') return;
		const node = value as Node & { fragment?: AST.Fragment };
		if (node.type === 'RegularElement' && !PRIMITIVES.has(node.name)) {
			const children = node.fragment.nodes.filter((child) => child.type !== 'Text' || child.data.trim() !== '');
			const isIgnored = children.some((child) => child.type === 'Comment' && child.data.includes(IGNORE));
			const kept = children.filter((child) => child.type !== 'Comment');
			const only = kept.at(0);
			if (!isIgnored && kept.length === 1 && only?.type === 'RegularElement' && PRIMITIVES.has(only.name)) {
				found.push(`${file}: <${node.name}> holds only a <${only.name}>`);
			}
		}
		for (const child of Object.values(node)) visit(child);
	};
	visit(parse(readFileSync(`${sourceRoot}${file}`, 'utf8'), { modern: true }).fragment);
	return found;
}

describe('an element that only wraps a layout primitive', () => {
	it('is not written anywhere in the site', () => {
		const files = readdirSync(sourceRoot, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.svelte'));
		expect(files.length).toBeGreaterThan(0);
		expect(files.flatMap((file) => offenses(file))).toEqual([]);
	});
});
