import { error } from '@sveltejs/kit';
import { billPage, jurisdictionPage } from '#lib/legislation.js';
import { legislation, snapshot } from '../../data.js';
import type { EntryGenerator, PageLoad } from './$types';

// One page per bill on the list, under its place. With no snapshot there are
// none, which vite.config.ts's handleUnseenRoutes allows for this route.
export const entries: EntryGenerator = () =>
	legislation.flatMap((place) => place.bills.map((bill) => ({ place: place.slug, bill: bill.slug })));

export const load: PageLoad = ({ params }) => {
	const place = legislation.find((candidate) => candidate.slug === params.place);
	const bill = place?.bills.find((candidate) => candidate.slug === params.bill);
	if (place === undefined || bill === undefined || snapshot === undefined) error(404, 'No such bill');
	return {
		place,
		bill,
		page: billPage(place, bill, snapshot),
		placePage: jurisdictionPage(place, snapshot),
		source: snapshot.source
	};
};
