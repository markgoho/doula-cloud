/**
 * Each Doula with the id their circle is drawn from, the reader first as 'You'.
 */
export function namedDoulas(names: readonly string[], ids: readonly string[] = [], readerId = ''): { id: string; name: string }[] {
	const named = names.map((name, index) => {
		const id = ids[index] ?? name;
		return { id, name: id === readerId ? 'You' : name };
	});
	return [...named.filter((doula) => doula.id === readerId), ...named.filter((doula) => doula.id !== readerId)];
}
