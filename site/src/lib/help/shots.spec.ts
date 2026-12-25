import { describe, expect, it } from 'vitest';
import { MENUS, READERS } from './content/pages.js';
import type { HelpSection } from './section.js';
import { ADMIN_SIGN_IN, READER_SIGN_INS, type Shot, type ShotList } from './shots.js';

const lists = import.meta.glob<{ default: ShotList }>('./content/shots/**/*.ts', { eager: true });
const sections = import.meta.glob<{ default: HelpSection }>('./content/sections/**/*.ts', { eager: true });

const files = Object.entries(lists).map(([path, { default: list }]) => ({ file: path.slice('./content/shots/'.length), list }));
const readersOf = (shot: Shot) => shot.eachReader ?? [shot.reader];

describe("Help's shot lists", () => {
	it('names each file after its page', () => {
		expect(files.map(({ file }) => file)).toEqual(files.map(({ list }) => `${list.page}.ts`));
	});

	it.each(files)('gives every picture in $file a name of its own', ({ list }) => {
		const names = list.shots.flatMap((shot) => (shot.eachReader === undefined ? [shot.name] : shot.eachReader.map((reader) => `${shot.name}-${reader}`)));
		expect(new Set(names).size).toBe(names.length);
	});

	it.each(files)('points every marker in $file at a part of the section', ({ list }) => {
		const section = sections[`./content/sections/${list.page}.ts`]?.default;
		const parts = section?.parts.map(({ key }) => key) ?? [];
		const marked = list.shots.flatMap(({ markers = [] }) => markers.map(({ part }) => part));
		expect(marked.filter((part) => !parts.includes(part))).toEqual([]);
	});

	it('takes the whole screen of each nav section for every reader who has it', () => {
		const nav = files.filter(({ list }) => list.shots.some(({ name, eachReader }) => name === 'screen' && eachReader !== undefined));
		for (const { list } of nav) {
			// A reader who signs in as someone else there has a shot of their own, such as screen-work-alone.
			const taken = list.shots.filter((shot) => shot.name === 'screen' || shot.name === `screen-${shot.reader}`).flatMap((shot) => readersOf(shot));
			const having = READERS.map(({ key }) => key).filter((reader) => (MENUS[reader] as readonly string[]).includes(list.page));
			expect(taken).toEqual(having);
		}
	});

	it('signs in as someone else for each reader, and as the Admin beside the Owner', () => {
		const people = [...Object.values(READER_SIGN_INS), ADMIN_SIGN_IN].map(({ practice, person }) => `${practice} ${person}`);
		expect(new Set(people).size).toBe(READERS.length + 1);
	});
});
