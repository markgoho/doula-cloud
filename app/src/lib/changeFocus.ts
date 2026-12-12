const held: { slug?: string } = {};

export function holdChangeFocus(slug: string): void {
	held.slug = slug;
}

export function takeChangeFocus(): string | undefined {
	const { slug } = held;
	held.slug = undefined;
	return slug;
}
