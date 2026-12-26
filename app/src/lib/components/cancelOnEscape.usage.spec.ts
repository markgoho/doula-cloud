import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { defined } from '#testing/defined.js';

/*
 * Every form on the Engagement record that has a Cancel gives Escape to the
 * shared rule (#4559, DESIGN.md "Escape in a form"). The files are found by
 * following the record's own imports, so a form added to it is asked without
 * anyone listing it.
 */
const SRC = fileURLToPath(new URL('../../', import.meta.url));
const RECORD = 'routes/practices/[practiceId]/engagements/[engagementId]/EngagementScreen.svelte';

/*
 * A Cancel that is not a form's own, with why.
 */
const NOT_A_FORM = new Map<string, string>([
	['lib/components/molecules/VisitSaveActs.svelte', 'the Buttons at the foot of a form its caller draws and gives onCancel'],
	['lib/components/molecules/FormActions.svelte', 'the link that leaves a page of its own; a form that opens in place gives the row its own Cancel Button'],
	[RECORD, 'End care with no birth outcome yet asks nothing: a link to the outcome, and Cancel, in a Drawer that closes itself']
]);

/*
 * A file whose attachment sits on what holds its forms, with why. A form added
 * to one of these is inside that element or needs its own.
 */
const HELD_ROUND_THE_FORM = new Map<string, string>([
	['lib/components/organisms/RecordPaymentForm.svelte', 'one section round the questions and the check step'],
	['lib/components/organisms/RefundPaymentForm.svelte', 'one section round the questions and the check step'],
	['lib/components/organisms/ReversePaymentForm.svelte', 'one section round the questions and the check step']
]);

const SCRIPT_STYLE_OR_COMMENT = /<(script|style)\b[\S\s]*?<\/\1>|<!--[\S\s]*?-->/g;
const FORM = /<(StackedForm|form)\b((?:=>|[^>])*)>([\S\s]*?)<\/\1>/g;
const A_CANCEL = /label="Cancel"|\bonCancel=|\{onCancel\}/;
const TAKES_THE_RULE = /\bonCancel=|\{onCancel\}|cancelOnEscape\(/;

const read = (file: string) => readFileSync(path.join(SRC, file), 'utf8');
const markupOf = (source: string) => source.replaceAll(SCRIPT_STYLE_OR_COMMENT, '');

function importsOf(file: string): string[] {
	return read(file)
		.matchAll(/from '([^']+\.svelte)'/g)
		.map((match) => defined(match[1]))
		.map((specifier) => (specifier.startsWith('#lib/') ? specifier.replace('#lib/', 'lib/') : path.join(path.dirname(file), specifier)))
		.filter((imported) => existsSync(path.join(SRC, imported)))
		.toArray();
}

function filesOfTheRecord(): string[] {
	const found = new Set<string>();
	const toRead = [RECORD];
	for (let file = toRead.pop(); file !== undefined; file = toRead.pop()) {
		if (found.has(file)) continue;
		found.add(file);
		toRead.push(...importsOf(file));
	}
	return [...found];
}

/*
 * The forms with a Cancel that do not take the rule.
 */
function formsWithoutTheRule(source: string): string[] {
	const markup = markupOf(source);
	return markup
		.matchAll(FORM)
		.filter((match) => A_CANCEL.test(defined(match[3])) && !TAKES_THE_RULE.test(defined(match[2])))
		.map((match) => match[0].slice(0, 80))
		.toArray();
}

function hasLooseCancel(source: string): boolean {
	const markup = markupOf(source);
	return markup.replaceAll(FORM, '').includes('label="Cancel"') && !markup.includes('cancelOnEscape(');
}

const files = filesOfTheRecord();
const withCancel = files.filter((file) => markupOf(read(file)).includes('label="Cancel"'));

describe('Escape in the forms of the Engagement record', () => {
	it('finds the forms there are', () => {
		expect(withCancel).toEqual(
			expect.arrayContaining(
				['VisitsPane', 'BirthPlanPane', 'ContractPane', 'CarePlanBriefing', 'PayerSection', 'ClaimsSection', 'OnCallPane'].map((name) =>
					path.join(path.dirname(RECORD), `${name}.svelte`)
				)
			)
		);
	});

	it.each(withCancel)('%s gives onCancel to its form, or puts cancelOnEscape on what holds it', (file) => {
		const isHeldRound = HELD_ROUND_THE_FORM.has(file) && /<section\b[^>]*cancelOnEscape\(/.test(read(file));
		expect(isHeldRound ? [] : formsWithoutTheRule(read(file))).toEqual([]);
		expect(hasLooseCancel(read(file))).toBe(NOT_A_FORM.has(file));
	});
});

describe('what it refuses', () => {
	const cancel = '<Button label="Cancel" onClick={() => close()} />';

	it('a StackedForm with a Cancel and no onCancel', () => {
		expect(formsWithoutTheRule('<StackedForm onSubmit={(event) => save(event)}>' + cancel + '</StackedForm>')).toHaveLength(1);
		expect(formsWithoutTheRule('<StackedForm onSubmit={save} onCancel={close}>' + cancel + '</StackedForm>')).toEqual([]);
	});

	it('a Cancel outside any form, with no cancelOnEscape round it', () => {
		expect(hasLooseCancel(`<div>${cancel}</div>`)).toBe(true);
		expect(hasLooseCancel(`<div {@attach cancelOnEscape(close)}>${cancel}</div>`)).toBe(false);
	});
});
