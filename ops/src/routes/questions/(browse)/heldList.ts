import { createContext } from 'svelte';
import type { QuestionList } from '#lib/questionList.svelte.js';

export const [questionList, keepQuestionList] = createContext<QuestionList>();
