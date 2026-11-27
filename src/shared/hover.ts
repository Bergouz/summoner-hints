import { championStatus } from './champions';
import {
	currentTurnAction,
	type ChampSelectSession,
	type ClientState,
} from './clientState';

type ChampSelectState = Extract<ClientState, { status: 'champ-select' }>;

// The local player's action that a click would change.
export type HoverTarget = { actionId: number; type: 'ban' | 'pick' };

export type HoverResult = { ok: true } | { ok: false; reason: string };

// During the player's own ban or pick turn, a click hovers that action. Otherwise it sets
// the pick intent on their next pick, which the client shows before their turn.
export function hoverTarget(session: ChampSelectSession): HoverTarget | null {
	const current = currentTurnAction(session);
	if (current) {
		return { actionId: current.id, type: current.type };
	}

	const nextPick = session.actions
		.flat()
		.find(
			(action) =>
				action.actorCellId === session.localPlayerCellId &&
				!action.completed &&
				action.type === 'pick'
		);
	return nextPick ? { actionId: nextPick.id, type: 'pick' } : null;
}

export function isBanning(session: ChampSelectSession): boolean {
	return hoverTarget(session)?.type === 'ban';
}

// Unowned champions can be banned, so the ban grid uses every champion (from Data Dragon);
// the pick grid uses the client's pickable list. Null while either is still loading.
export function shownChampionIds(
	state: ChampSelectState,
	allChampionIds: number[] | null
): number[] | null {
	return isBanning(state.session) ? allChampionIds : state.pickableChampionIds;
}

// Picks declared by the local player's team: a champion on a pick action not locked yet.
// The enemy team is ignored.
export function declaredChampionIds(session: ChampSelectSession): Set<number> {
	const team = new Set(session.myTeam.map((player) => player.cellId));
	team.add(session.localPlayerCellId);
	return new Set(
		session.actions
			.flat()
			.filter(
				(action) =>
					action.type === 'pick' &&
					!action.completed &&
					action.championId > 0 &&
					team.has(action.actorCellId)
			)
			.map((action) => action.championId)
	);
}

// Checked again in the main process on every click, so a stale window can't send a hover
// the current state no longer allows. Declared picks stay allowed; the client warns.
export function checkHover(
	state: ClientState,
	championId: number,
	allChampionIds: number[] | null
): { ok: true; target: HoverTarget } | { ok: false; reason: string } {
	if (state.status !== 'champ-select') {
		return { ok: false, reason: 'not in Champion Select' };
	}
	const target = hoverTarget(state.session);
	if (!target) {
		return { ok: false, reason: 'no ban or pick left to hover' };
	}
	const shown = shownChampionIds(state, allChampionIds);
	if (!shown) {
		return { ok: false, reason: `${target.type} list not loaded yet` };
	}
	if (!shown.includes(championId)) {
		return {
			ok: false,
			reason: `champion ${championId} is not in the ${target.type} list`,
		};
	}
	const status = championStatus(state.session, championId);
	if (status !== 'available') {
		return { ok: false, reason: `champion ${championId} is already ${status}` };
	}
	return { ok: true, target };
}
