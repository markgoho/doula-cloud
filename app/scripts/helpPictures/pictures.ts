// Which pictures a shot list asks for, and who is signed in for each.
import type { ReaderKey } from '../../../site/src/lib/help/section';
import { READER_SIGN_INS, type Shot, type ShotList, type SignIn } from '../../../site/src/lib/help/shots';

/**
One picture to take: a shot for one reader.
*/
export interface Picture {
	page: string;
	name: string;
	reader: ReaderKey;
	shot: Shot;
}

export function picturesOf({ page, shots }: ShotList): Picture[] {
	return shots.flatMap((shot): Picture[] =>
		shot.eachReader === undefined
			? [{ page, name: shot.name, reader: shot.reader, shot }]
			: shot.eachReader.map((reader) => ({ page, name: `${shot.name}-${reader}`, reader, shot }))
	);
}

export function signInOf({ shot, reader }: Picture): SignIn | 'nobody' {
	return shot.signIn ?? READER_SIGN_INS[reader];
}
