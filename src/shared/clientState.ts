// Shapes of the League client's Champion Select session, limited to the fields we use.
export type ChampSelectAction = {
	id: number;
	actorCellId: number;
	championId: number;
	type: string;
	completed: boolean;
	isInProgress: boolean;
};

export type ChampSelectPlayer = {
	cellId: number;
	championId: number;
};

// Observed phases: PLANNING, then BAN_PICK, then FINALIZATION.
export type ChampSelectSession = {
	localPlayerCellId: number;
	actions: ChampSelectAction[][];
	myTeam: ChampSelectPlayer[];
	theirTeam: ChampSelectPlayer[];
	timer: { phase: string };
};

export const BAN_PICK_PHASE = 'BAN_PICK';

// The client already marks the first ban as in progress during PLANNING, so an action only
// counts as the player's turn once the phase is BAN_PICK.
export function currentTurnAction(
	session: ChampSelectSession
): (ChampSelectAction & { type: 'ban' | 'pick' }) | null {
	if (session.timer.phase !== BAN_PICK_PHASE) {
		return null;
	}
	const current = session.actions
		.flat()
		.find(
			(action) =>
				action.actorCellId === session.localPlayerCellId &&
				action.isInProgress &&
				!action.completed &&
				(action.type === 'ban' || action.type === 'pick')
		);
	return current ? (current as ChampSelectAction & { type: 'ban' | 'pick' }) : null;
}

// The full state the main process sends to the window on every change.
// pickableChampionIds is null until the client answers for this Champion Select.
export type ClientState =
	| { status: 'client-closed' }
	| { status: 'waiting' }
	| {
			status: 'champ-select';
			session: ChampSelectSession;
			pickableChampionIds: number[] | null;
	  };

export type ChampSelectSummary = {
	bans: number;
	picks: number;
	myTurn: 'ban' | 'pick' | null;
};

export function summarizeSession(session: ChampSelectSession): ChampSelectSummary {
	const actions = session.actions.flat();
	const done = actions.filter((action) => action.completed && action.championId > 0);

	return {
		bans: done.filter((action) => action.type === 'ban').length,
		picks: done.filter((action) => action.type === 'pick').length,
		myTurn: currentTurnAction(session)?.type ?? null,
	};
}
