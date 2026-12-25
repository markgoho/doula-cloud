/**
 * How hard words are to read: their sentences, their syllables and their
 * Flesch-Kincaid grade.
 */

// A sentence ends where the next one starts with a capital, so "8 a.m. on Friday" is not two.
const SENTENCE_END = /(?<=[!.?][")’”]?)\s+(?=["(“]?[\dA-Z])/;
const WORD = /[\dA-Za-z][\w'’,.-]*/g;

export function sentencesOf(text: string): string[] {
	return text.split(SENTENCE_END).filter((sentence) => wordsOf(sentence).length > 0);
}

export function wordsOf(text: string): string[] {
	return text.match(WORD) ?? [];
}

// Words the rules below count wrong, and Help uses.
const COUNTED: Readonly<Record<string, number>> = { anyone: 3, area: 3, areas: 3, beyond: 2, every: 2, everyone: 3, people: 2, someone: 2 };

const VOWELS = /[aeiouy]+/g;
// An "e" that is written and not said: "time", "pressed", "makes", "engagement".
const SILENT = [/[^aeiouy]e$(?<![^aeiouy]le)/, /[^aeiouydt]ed$/, /[^aeiouycgsxz]es$(?<!(?:[cs]h|[^aeiouy]l)es)/, /[^aeiouy]e(?=ful|less|ly$|ment)/];
// Two vowels together that are said apart: "Client", "actual", "paying", "created".
const APART = [/[^cgst]i[ao]/, /[^gq]ua/, /[^ct]ie(?=nt|t)/, /eo/, /[aeiouy]ing/, /creat(?=e|i|o)/];

function syllablesOf(word: string): number {
	const letters = word.toLowerCase().replaceAll(/[^a-z]/g, '');
	const counted = COUNTED[letters];
	if (counted !== undefined) return counted;
	const groups = letters.match(VOWELS)?.length ?? 0;
	const silent = SILENT.filter((pattern) => pattern.test(letters)).length;
	const apart = APART.filter((pattern) => pattern.test(letters)).length;
	return Math.max(1, groups - silent + apart);
}

export function syllables(word: string): number {
	return word
		.split('-')
		.map((part) => syllablesOf(part))
		.reduce((sum, count) => sum + count, 0);
}

/**
 * The Flesch-Kincaid grade of these lines read together. Each ends its last
 * sentence, with or without a period.
 */
export function gradeOf(lines: readonly string[]): number {
	const words = lines.flatMap((line) => wordsOf(line));
	if (words.length === 0) return 0;
	const sentences = lines.flatMap((line) => sentencesOf(line));
	const spoken = words.map((word) => syllables(word)).reduce((sum, count) => sum + count, 0);
	return 0.39 * (words.length / sentences.length) + 11.8 * (spoken / words.length) - 15.59;
}
