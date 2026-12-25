import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { globFiles } from './globFiles';
import { defined } from '#testing/defined.js';

/*
 * Every form a Staff member fills in keeps what was typed through a reload of the
 * tab, or says beside itself why not (ADR-0059, position 6): `keeps` on a
 * `StackedForm`, `keepsTyped` on a form of its own, or a comment above it with
 * `typed-work:ignore:` and the reason. The portal and the signed-out pages keep
 * nothing on the device, so there none of the three may be used.
 */
const appRoot = fileURLToPath(new URL('../../', import.meta.url));

const NOT_MARKUP = /<(script|style)\b[\S\s]*?<\/\1>/g;
const COMMENT = /<!--[\S\s]*?-->/g;
const FORM = /<(?:form|StackedForm)\b/g;
const COMMENTS_ABOVE = /(?:<!--[\S\s]*?-->\s*)*$/;
const REASON = /typed-work:ignore:\s*\S/;
const KEEPS = /\bkeeps\b|\bkeepsTyped\b/;
const KEEPS_ANYTHING = /\bkeeps=|\{keeps\}|keepsTyped|keepsAnswers/;

const STACKED_FORM = 'src/lib/components/molecules/StackedForm.svelte';

const isKeptOffTheDevice = (file: string) => file.startsWith('src/routes/portal/') || file.startsWith('src/routes/(signed-out)/');

function read(file: string): string {
	return readFileSync(new URL(encodeURI(file), `file://${appRoot}`), 'utf8');
}

const blank = (block: string) => block.replaceAll(/[^\n]/g, ' ');

/**
A tag's own text, to the `>` that ends it and not one inside an attribute's braces.
*/
function tagAt(source: string, start: number): string {
	let depth = 0;
	let end = start;
	for (; end < source.length; end += 1) {
		const character = source[end];
		if (character === '{') depth += 1;
		else if (character === '}') depth -= 1;
		else if (character === '>' && depth === 0) break;
	}
	return source.slice(start, end);
}

function silentForms(source: string): string[] {
	const markup = source.replaceAll(NOT_MARKUP, (block) => blank(block));
	return markup
		.replaceAll(COMMENT, (comment) => blank(comment))
		.matchAll(FORM)
		.map(({ index }) => ({ tag: tagAt(markup, index), above: markup.slice(0, index) }))
		.filter(({ tag, above }) => {
			const [comments] = defined(COMMENTS_ABOVE.exec(above));
			return !KEEPS.test(tag) && !REASON.test(comments);
		})
		.map(({ above }) => `line ${above.split('\n').length}`)
		.toArray();
}

const files = globFiles('src/{lib/components,routes}/**/*.svelte', { cwd: appRoot }).filter(
	(file) => !file.startsWith('src/routes/style-guide/') && file !== STACKED_FORM
);
const staff = files.filter((file) => !isKeptOffTheDevice(file) && read(file).search(FORM) !== -1);
const offTheDevice = files.filter((file) => isKeptOffTheDevice(file));

describe('what is typed in a form', () => {
	it('finds the forms', () => {
		expect(staff.length).toBeGreaterThan(50);
		expect(offTheDevice.length).toBeGreaterThan(20);
	});

	it.each(staff)('is kept through a reload, or the reason is beside the form, in %s', (file) => {
		expect(silentForms(read(file))).toEqual([]);
	});

	it.each(offTheDevice)('is never put on the device by %s', (file) => {
		expect(read(file)).not.toMatch(KEEPS_ANYTHING);
	});

	it('sees a form that says nothing, one that keeps, and one with its reason', () => {
		expect(silentForms('<p>\n<StackedForm onSubmit={() => (a > b)}>')).toEqual(['line 2']);
		expect(silentForms('<StackedForm onSubmit={(event) => save(event)} keeps="note">')).toEqual([]);
		expect(silentForms("<form {@attach keepsTyped(() => 'name')}>")).toEqual([]);
		expect(silentForms('<!-- typed-work:ignore: a filter. -->\n<!-- stacked-form:ignore: one row. -->\n<form>')).toEqual([]);
		expect(silentForms('<!-- typed-work:ignore: a filter. -->\n<p></p>\n<form>')).toEqual(['line 3']);
	});
});
