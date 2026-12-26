import { createContext } from 'svelte';
import type { PracticeLists } from '#lib/practiceLists.js';

export const [practiceLists, keepPracticeLists] = createContext<PracticeLists>();
