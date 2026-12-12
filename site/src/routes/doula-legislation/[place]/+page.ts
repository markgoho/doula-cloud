import { error } from '@sveltejs/kit';
import { jurisdictionPage } from '#lib/legislation.js';
import { legislation, snapshot } from '../data.js';
import type { EntryGenerator, PageLoad } from './$types';

// One page per place with a bill on the list. With no snapshot there are
// none, which vite.config.ts's handleUnseenRoutes allows for this route.
export const entries: EntryGenerator = () => legislation.map((place) => ({ place: place.slug }));

export const load: PageLoad = ({ params }) => {
	const place = legislation.find((candidate) => candidate.slug === params.place);
	if (place === undefined || snapshot === undefined) error(404, 'No bills for that place');
	return { place, page: jurisdictionPage(place, snapshot), source: snapshot.source, checkedOn: snapshot.checkedOn };
};
