// Reads a built page's HTML for the JSON-LD an indexed page carries (#4336).

// Indexed pages that carry none: the legal texts, the support page, and a
// Practice's request form.
const WITHOUT = /^(?:terms|privacy|support)(?:[./]|$)|^p\/[^/]+\/request(?:[./]|$)/;

const BLOCK = /<script type="application\/ld\+json">(.*?)<\/script>/gs;
const NOINDEX = '<meta name="robots" content="noindex';
const CANONICAL = /<link rel="canonical" href="([^"]*)"/;

type Node = Record<string, unknown>;

function isNode(value: unknown): value is Node {
	return typeof value === 'object' && value !== null;
}

function graphOf(json: string): Node[] | undefined {
	try {
		const data: unknown = JSON.parse(json);
		return isNode(data) && Array.isArray(data['@graph']) ? data['@graph'].filter((node) => isNode(node)) : undefined;
	} catch {
		return undefined;
	}
}

// Ids a node points at, such as its publisher's: an object with only an @id.
function referencesOf(node: Node): unknown[] {
	return Object.values(node).flatMap((value) =>
		isNode(value) && Object.keys(value).length === 1 && '@id' in value ? [value['@id']] : []
	);
}

/**
 * What is wrong with one built page's structured data, or an empty list.
 * `file` is its path in the build, such as `tools/x.html`.
 */
export function structuredDataProblems(file: string, html: string): string[] {
	const blocks = html.matchAll(BLOCK).map((match) => String(match[1])).toArray();
	const expected = html.includes(NOINDEX) || WITHOUT.test(file) ? 0 : 1;
	if (blocks.length !== expected) return [`has ${blocks.length} JSON-LD blocks, not ${expected}`];
	return blocks.flatMap((block) => {
		const graph = graphOf(block);
		if (graph === undefined) return ['its JSON-LD is not a graph'];
		const canonical = String(CANONICAL.exec(html)?.[1]);
		const ids = new Set(graph.map((node) => node['@id']));
		return [
			...(graph.some((node) => node['url'] === canonical) ? [] : [`no node's url is the canonical, ${canonical}`]),
			...graph
				.flatMap((node) => referencesOf(node))
				.filter((id) => !ids.has(id))
				.map((id) => `nothing in the block defines ${String(id)}`)
		];
	});
}
