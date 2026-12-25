import { tick } from 'svelte';
import { SvelteDate } from 'svelte/reactivity';
import { apiFetchWithSession } from '#lib/api.js';
import {
	ClientReadError,
	loadClientActivityPage,
	loadClientDetail,
	recordOf,
	survivorOf,
	type ClientDetailRead,
	type RecordActivityEntry,
	type RecordActivityPage
} from '#lib/clientDetail.js';
import {
	eraseClient,
	finishErasure,
	loadEraseEligibility,
	loadErasureHold,
	recordClientTold,
	type EraseEligibility,
	type ErasureHold
} from '#lib/clientErasure.js';
import { formatInstant } from '#lib/dates.js';
import { sendPortalInvite } from '#lib/engagementDetail.js';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { PageRead } from '#lib/pageRead.svelte.js';
import { PaginatedList } from '#lib/paginatedList.svelte.js';
import { firstName, fullName } from '#lib/personName.js';
import { practiceTimeZone } from '#lib/practiceZone.js';
import { isOffline } from '#lib/readWords.js';
import { SectionState } from '#lib/sectionState.svelte.js';
import { erasedContact, isUnderWay, type ErasedContact } from './clientSections.js';

const UNREAD = "We couldn't load this Client's record.";

interface Screen {
	practiceId: () => string;
	clientId: () => string;
	isOwner: () => boolean;
	/**
	What else on the screen a change to the record makes stale.
	*/
	onChanged?: () => void;
}

/**
 * One Client's own record, and the acts on it: the details, the history,
 * the invite to sign in, and erasing. It is on the Client's page whether or
 * not there is care yet, so both screens hold one of these.
 */
export class ClientRecordState {
	readonly #screen: Screen;
	readonly #load = () => loadClientDetail(apiFetchWithSession, this.practiceId, this.clientId);
	readonly read = new PageRead<ClientDetailRead>({ hold: 'client', holdSearch: [] });
	readonly detail = $derived(recordOf(this.read.value));
	readonly fullName = $derived(this.detail ? fullName(this.detail) : '');
	readonly name = $derived(this.detail ? firstName(this.detail) : '');
	isMissing = $state(false);

	readonly activity = new PaginatedList<RecordActivityEntry>({
		first: { items: [], hasMore: false },
		loadPage: async (cursor) => {
			try {
				return await loadClientActivityPage(apiFetchWithSession, this.practiceId, this.clientId, cursor);
			} catch (error) {
				if (error instanceof TypeError) throw error;
				throw new Error("We couldn't load more Activity.", { cause: error });
			}
		},
		failureMessage: "We couldn't load more Activity."
	});
	readonly activityLoad = new SectionState<RecordActivityPage | undefined>(undefined);

	eligibility = $state<EraseEligibility>();
	eligibilityError = $state('');
	eraseError = $state('');

	hold = $state<ErasureHold>();
	holdError = $state('');
	toldContact = $state<ErasedContact>();
	isTelling = $state(false);

	isInviteBusy = $state(false);
	inviteSent = $state('');
	inviteLink = $state('');
	inviteError = $state('');

	load = async (): Promise<void> => {
		await this.read.load(this.#load, (error) => {
			this.isMissing = error instanceof ClientReadError && error.status === 404;
			return isOffline(error) ? CONNECTION_PROBLEM : UNREAD;
		});
		if (this.#screen.isOwner() && this.detail?.erasedAt) void this.loadHold();
	};

	refresh = async (): Promise<void> => {
		await this.read.refresh(this.#load, UNREAD);
		this.changed();
	};

	/**
	The history is stale once the record changes, and so is what the screen says of it.
	*/
	changed = (): void => {
		void this.loadActivity();
		this.#screen.onChanged?.();
	};

	loadActivity = async (): Promise<void> => {
		let drawn = 0;
		await this.activityLoad.load(
			async () => {
				try {
					return await loadClientActivityPage(apiFetchWithSession, this.practiceId, this.clientId, '');
				} catch (error) {
					if (error instanceof TypeError) throw error;
					throw Object.assign(new Error("We couldn't load the Activity.", { cause: error }), {
						status: (error as { status?: number }).status
					});
				}
			},
			"We couldn't load the Activity.",
			{
				hold: 'client-activity',
				apply: (first) => {
					this.activity.reset(first);
					drawn = first.items.length;
				},
				canRedraw: () => !this.activity.isLoadingMore && this.activity.items.length <= drawn
			}
		);
	};

	loadEligibility = async (): Promise<void> => {
		this.eligibilityError = '';
		this.eligibility = undefined;
		try {
			this.eligibility = await loadEraseEligibility(apiFetchWithSession, this.practiceId, this.clientId);
		} catch (error) {
			this.eligibilityError = isOffline(error) ? CONNECTION_PROBLEM : `We couldn't check whether ${this.name}'s data can be erased.`;
		}
	};

	loadHold = async (): Promise<void> => {
		this.holdError = '';
		try {
			this.hold = await loadErasureHold(apiFetchWithSession, this.practiceId, this.clientId);
		} catch (error) {
			this.holdError = isOffline(error) ? CONNECTION_PROBLEM : `We couldn't read the records kept for ${this.name}.`;
		}
	};

	tell = async (): Promise<void> => {
		this.holdError = '';
		this.isTelling = true;
		try {
			this.hold = await recordClientTold(apiFetchWithSession, this.practiceId, this.clientId);
			this.changed();
		} catch (error) {
			this.holdError = isOffline(error) ? CONNECTION_PROBLEM : (error instanceof Error ? error.message : "We couldn't record this. Try again.");
		} finally {
			this.isTelling = false;
		}
	};

	finish = async (): Promise<void> => {
		this.holdError = '';
		try {
			this.hold = await finishErasure(apiFetchWithSession, this.practiceId, this.clientId);
			this.changed();
		} catch (error) {
			this.holdError = isOffline(error)
				? CONNECTION_PROBLEM
				: (error instanceof Error ? error.message : "We couldn't finish deleting these records. Try again.");
			throw error;
		}
	};

	/**
	`onErased` runs once the data is gone and before what is kept is drawn, for the screen to put away what showed it.
	*/
	erase = async (onErased: () => void): Promise<void> => {
		this.eraseError = '';
		try {
			const before = this.detail;
			const { held } = await eraseClient(apiFetchWithSession, this.practiceId, this.clientId);
			const isReread = await this.read.refresh(this.#load, () => UNREAD);
			if (!isReread && !held) this.read.fail(this.read.refreshError);
			onErased();
			await tick();
			if (before && held) {
				this.toldContact = erasedContact(before, held.notice);
				this.hold = { held: true, canFinish: false, ...held };
			}
			this.changed();
		} catch (error) {
			this.eraseError = isOffline(error) ? CONNECTION_PROBLEM : "We couldn't erase this data. Try again.";
			throw error;
		}
	};

	invite = async (): Promise<void> => {
		const care = this.detail?.engagements.toSorted((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)) ?? [];
		const target = care.find((piece) => isUnderWay(piece)) ?? care[0];
		if (!target) return;
		this.isInviteBusy = true;
		this.inviteError = '';
		this.inviteSent = '';
		this.inviteLink = '';
		try {
			const { inviteToken } = await sendPortalInvite(apiFetchWithSession, { practiceId: this.practiceId, engagementId: target.engagementId });
			this.inviteLink = `${location.origin}/portal/accept-invite#token=${inviteToken}`;
			this.inviteSent = `Sent ${formatInstant(new SvelteDate().toISOString(), practiceTimeZone())}.`;
			void this.refresh();
			await tick();
			document.querySelector<HTMLElement>('[data-invite-sent]')?.focus();
		} catch (error) {
			this.inviteError = isOffline(error) ? CONNECTION_PROBLEM : "We couldn't send the invite. Try again.";
		} finally {
			this.isInviteBusy = false;
		}
	};

	constructor(screen: Screen) {
		this.#screen = screen;
	}

	get practiceId(): string {
		return this.#screen.practiceId();
	}

	get clientId(): string {
		return this.#screen.clientId();
	}

	get isHeldShown(): boolean {
		return this.#screen.isOwner() && (this.hold ? this.hold.held : this.holdError !== '');
	}

	get survivorId(): string | undefined {
		return survivorOf(this.read.value);
	}
}
