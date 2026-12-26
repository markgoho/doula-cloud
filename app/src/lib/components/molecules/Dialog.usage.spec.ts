import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { globFiles } from '#lib/globFiles.js';
import { defined } from '#testing/defined.js';

/*
 * A dialog holds one quick act or one short fact and never scrolls, at 320px
 * included (ADR-0077). Whether a given dialog's content fits is measured in
 * `Dialog.svelte.spec.ts`; this reads the call sites and refuses the shapes
 * that grow past a window: a pick list, a choice group, a form component, a
 * long text box, or more than two fields. Those belong in a `Drawer`, which
 * may scroll, or on a page. A form in a file beside the page is read as if it
 * were written inside the dialog; one from anywhere else can't be, and is
 * refused.
 */

const SRC = new URL('../../../', import.meta.url).pathname;
const MOST_FIELDS_IN_A_DIALOG = 2;

const GROWS = [
	['a pick list', /\{#each\b/],
	['a radio group', /<RadioGroup\b/],
	['a checkbox group', /<CheckboxGroup\b/],
	['a long text box', /<Textarea\b/],
	['a form component', /<(?!StackedForm)[A-Z]\w*Form\b/]
] as const;

/*
 * A dialog whose content is a snippet this file cannot see into names the
 * snippet here, with why it is still one quick act.
 */
const OPAQUE_BUT_QUICK = new Map<string, string>([
	['doulaPanel', 'drawn in a Dialog only while one Doula is on the work, where it holds the one "Remove" confirm and nothing else']
]);

function dialogBlocks(source: string): string[] {
	return source.matchAll(/<Dialog\b[\s\S]*?<\/Dialog>/g).map((match) => match[0]).toArray();
}

function withFormsBeside(file: string, block: string): string {
	return block.replaceAll(/<([A-Z]\w*Form)\b[^>]*\/>/g, (tag, name: string) => {
		const beside = path.join(SRC, path.dirname(file), `${name}.svelte`);
		return existsSync(beside) ? readFileSync(beside, 'utf8').replace(/<script[\s\S]*?<\/script>/, '') : tag;
	});
}

function fieldCount(block: string): number {
	return block.matchAll(/<(LabeledField|DateFields|DateRangeFields)\b/g).toArray().length;
}

function sources(): { file: string; source: string }[] {
	return globFiles('**/*.svelte', { cwd: SRC })
		.filter((file) => !file.startsWith(`routes${path.sep}style-guide`) && !file.endsWith('Dialog.svelte'))
		.map((file) => ({ file, source: readFileSync(path.join(SRC, file), 'utf8') }));
}

describe('every Dialog in the app', () => {
	const blocks = sources().flatMap(({ file, source }) => dialogBlocks(source).map((block) => ({ file, block: withFormsBeside(file, block) })));

	it('finds the dialogs there are', () => {
		expect(blocks.length).toBeGreaterThan(0);
	});

	it.each(blocks.map((entry) => [entry.file, entry.block] as const))('holds one quick act or one short fact: %s', (_file, block) => {
		for (const [what, pattern] of GROWS) expect(pattern.test(block), `holds ${what}; use a Drawer`).toBe(false);
		expect(fieldCount(block), 'holds more than two fields; use a Drawer').toBeLessThanOrEqual(MOST_FIELDS_IN_A_DIALOG);
		for (const match of block.matchAll(/\{@render (\w+)\(/g)) {
			const name = defined(match[1]);
			expect(OPAQUE_BUT_QUICK.has(name), `${name} is a snippet this check cannot see into; name it in OPAQUE_BUT_QUICK`).toBe(true);
		}
	});
});

describe('the shapes it refuses', () => {
	it('counts a Dialog written across lines', () => {
		expect(dialogBlocks('<Dialog\n\tlabel="x"\n>\n<p>a</p>\n</Dialog>')).toHaveLength(1);
	});

	it('reads a form that sits beside the page, and leaves one that does not', () => {
		const page = path.join('routes', '(person)', 'account', '+page.svelte');
		expect(withFormsBeside(page, '<PhoneForm session={person} />')).toContain('<LabeledField');
		expect(withFormsBeside(page, '<ElsewhereForm />')).toBe('<ElsewhereForm />');
	});

	it('counts the fields in a block', () => {
		expect(fieldCount('<LabeledField /><DateFields /><LabeledField />')).toBe(3);
	});
});
