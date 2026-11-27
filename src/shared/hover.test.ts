import { describe, expect, it } from 'vitest';
import type { ChampSelectAction, ClientState } from './clientState';
import { checkHover, declaredChampionIds, hoverTarget, shownChampionIds } from './hover';

function action(overrides: Partial<ChampSelectAction>): ChampSelectAction {
	return {
		id: 1,
		actorCellId: 0,
		championId: 0,
		type: 'pick',
		completed: false,
		isInProgress: false,
		...overrides,
	};
}

// Local player is cell 0, teammate is cell 1, enemy is cell 5.
function champSelect(
	actions: ChampSelectAction[],
	options: { pickable?: number[] | null; phase?: string } = {}
): Extract<ClientState, { status: 'champ-select' }> {
	return {
		status: 'champ-select',
		session: {
			localPlayerCellId: 0,
			myTeam: [
				{ cellId: 0, championId: 0 },
				{ cellId: 1, championId: 0 },
			],
			theirTeam: [{ cellId: 5, championId: 0 }],
			actions: [actions],
			timer: { phase: options.phase ?? 'BAN_PICK' },
		},
		pickableChampionIds: options.pickable === undefined ? [103, 86] : options.pickable,
	};
}

// Every champion from Data Dragon, including ones the player doesn't own.
const allChampionIds = [103, 86, 99, 222];

const myBan = action({ id: 10, type: 'ban' });
const myBanTurn = { ...myBan, isInProgress: true };
const myPick = action({ id: 20, type: 'pick' });

describe('hoverTarget', () => {
	it('sets pick intent on the next pick before the player acts', () => {
		const { session } = champSelect([myBan, myPick]);
		expect(hoverTarget(session)).toEqual({ actionId: 20, type: 'pick' });
	});

	// Seen live: during PLANNING the client already marks the first ban in progress.
	it('sets pick intent during PLANNING even if the ban is marked in progress', () => {
		const { session } = champSelect([myBanTurn, myPick], { phase: 'PLANNING' });
		expect(hoverTarget(session)).toEqual({ actionId: 20, type: 'pick' });
	});

	it('targets the ban during the player’s own ban turn', () => {
		const { session } = champSelect([myBanTurn, myPick]);
		expect(hoverTarget(session)).toEqual({ actionId: 10, type: 'ban' });
	});

	it('targets the pick during the player’s own pick turn', () => {
		const { session } = champSelect([
			{ ...myBan, completed: true },
			{ ...myPick, isInProgress: true },
		]);
		expect(hoverTarget(session)).toEqual({ actionId: 20, type: 'pick' });
	});

	it('ignores other players’ actions and returns null once the pick is locked', () => {
		const { session } = champSelect([
			action({ id: 30, actorCellId: 4, isInProgress: true }),
			{ ...myPick, completed: true, championId: 103 },
		]);
		expect(hoverTarget(session)).toBeNull();
	});
});

describe('shownChampionIds', () => {
	it('shows every champion during the player’s own ban turn', () => {
		expect(shownChampionIds(champSelect([myBanTurn]), allChampionIds)).toEqual(
			allChampionIds
		);
	});

	it('shows the pickable list otherwise, including PLANNING', () => {
		expect(shownChampionIds(champSelect([myBan, myPick]), allChampionIds)).toEqual([
			103, 86,
		]);
		expect(
			shownChampionIds(champSelect([myBanTurn], { phase: 'PLANNING' }), allChampionIds)
		).toEqual([103, 86]);
	});

	it('is null during a ban turn while champion data is loading', () => {
		expect(shownChampionIds(champSelect([myBanTurn]), null)).toBeNull();
	});
});

describe('declaredChampionIds', () => {
	it('collects unlocked picks declared by the player and teammates only', () => {
		const { session } = champSelect([
			{ ...myPick, championId: 268 },
			action({ id: 21, actorCellId: 1, championId: 136 }),
			action({ id: 22, actorCellId: 1, championId: 34, completed: true }),
			action({ id: 23, actorCellId: 5, championId: 99 }),
		]);
		expect([...declaredChampionIds(session)].sort()).toEqual([136, 268]);
	});
});

describe('checkHover', () => {
	it('allows an available champion from the shown list', () => {
		expect(checkHover(champSelect([myPick]), 103, allChampionIds)).toEqual({
			ok: true,
			target: { actionId: 20, type: 'pick' },
		});
	});

	it('allows banning an unowned champion', () => {
		expect(checkHover(champSelect([myBanTurn]), 222, allChampionIds).ok).toBe(true);
	});

	it('allows banning a teammate’s declared pick; the client warns instead', () => {
		const state = champSelect([
			myBanTurn,
			action({ id: 21, actorCellId: 1, championId: 99 }),
		]);
		expect(checkHover(state, 99, allChampionIds).ok).toBe(true);
	});

	it('refuses outside Champion Select', () => {
		expect(checkHover({ status: 'waiting' }, 103, allChampionIds).ok).toBe(false);
	});

	it('refuses champions missing from the shown list', () => {
		expect(checkHover(champSelect([myPick]), 222, allChampionIds).ok).toBe(false);
	});

	it('refuses while the shown list has not loaded', () => {
		expect(
			checkHover(champSelect([myPick], { pickable: null }), 103, allChampionIds).ok
		).toBe(false);
		expect(checkHover(champSelect([myBanTurn]), 103, null).ok).toBe(false);
	});

	it('refuses champions already locked by anyone', () => {
		const state = champSelect([
			action({ id: 40, actorCellId: 5, type: 'ban', championId: 86, completed: true }),
			myBanTurn,
		]);
		expect(checkHover(state, 86, allChampionIds)).toEqual({
			ok: false,
			reason: 'champion 86 is already banned',
		});
	});
});
