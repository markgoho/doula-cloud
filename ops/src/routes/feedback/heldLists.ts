import { createContext } from 'svelte';
import type { FeedbackLists } from '#lib/feedbackLists.js';

export const [feedbackLists, keepFeedbackLists] = createContext<FeedbackLists>();
