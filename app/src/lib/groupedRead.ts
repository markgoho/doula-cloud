import type { StreamedRead } from './streamedRead.svelte.js';

/**
 * One read per group, settled together: the groups of a list that is drawn
 * in groups, each paging on its own. A group that fails fails the whole
 * read, so a refusal is the screen's.
 */
export async function readGroups<Group extends string, Page, Data>(
	groups: readonly Group[],
	reads: Promise<StreamedRead<Page>>[],
	data: (pages: Record<Group, Page>) => Data
): Promise<StreamedRead<Data>> {
	const settled = await Promise.all(reads);
	const failed = settled.find((read): read is Extract<StreamedRead<Page>, { isLoaded: false }> => !read.isLoaded);
	if (failed) return failed;
	const pages = settled.map((read) => (read as { value: Page }).value);
	return { isLoaded: true, value: data(Object.fromEntries(groups.map((group, index) => [group, pages[index]!])) as Record<Group, Page>) };
}
