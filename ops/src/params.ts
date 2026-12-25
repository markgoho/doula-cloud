/* eslint-disable unicorn-js/name-replacements -- SvelteKit reads its route matchers from src/params.ts, from an export named params */
import { defineParams } from '@sveltejs/kit/params';
import { isFilterSlug } from './lib/questions.ts';

export const params = defineParams({ questionFilter: (value) => (isFilterSlug(value) ? value : undefined) });
