import type { ActivityEntryView, ActivityList } from './activityEntry.js';
import type { IconName } from './components/atoms/Icon/manifest.js';
import { formatActivityClock } from './dates.js';

export interface HistoryEvent {
	at: string;
	icon: IconName;
	/**
	What happened, in the words the reader's own screen uses.
	*/
	title: string;
	who: string;
	lists?: readonly ActivityList[];
}

/**
 * A record's own history as `ActivityEntries` draws it, for a screen that
 * words its events itself (#4741). The clock stands alone, because the day is
 * the heading over it.
 */
export function historyEntries(events: readonly HistoryEvent[], timeZone: string): ActivityEntryView[] {
	return events.map(({ who, ...event }, index) => ({
		...event,
		id: `${event.at} ${index}`,
		meta: `${who}, ${formatActivityClock(event.at, timeZone)}`,
		isSmall: false,
		isAlarm: false
	}));
}
