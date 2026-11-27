import { describe, expect, it } from 'vitest';
import { summarizeSession, type ChampSelectAction } from './clientState';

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

describe('summarizeSession', () => {
	it('counts completed bans and picks and detects the local turn', () => {
		const summary = summarizeSession({
			localPlayerCellId: 2,
			myTeam: [],
			theirTeam: [],
			timer: { phase: 'BAN_PICK' },
			actions: [
				[
					action({ type: 'ban', championId: 10, completed: true }),
					action({ type: 'ban', championId: 0, completed: true }),
				],
				[
					action({ type: 'pick', championId: 22, completed: true }),
					action({ type: 'pick', actorCellId: 2, isInProgress: true }),
				],
			],
		});

		expect(summary).toEqual({ bans: 1, picks: 1, myTurn: 'pick' });
	});

	it('reports no turn when another player is acting', () => {
		const summary = summarizeSession({
			localPlayerCellId: 2,
			myTeam: [],
			theirTeam: [],
			timer: { phase: 'BAN_PICK' },
			actions: [[action({ type: 'ban', actorCellId: 5, isInProgress: true })]],
		});

		expect(summary.myTurn).toBeNull();
	});

	// Seen live: the client marks the first ban in progress before bans are possible.
	it('reports no ban turn during PLANNING even if the ban is marked in progress', () => {
		const summary = summarizeSession({
			localPlayerCellId: 2,
			myTeam: [],
			theirTeam: [],
			timer: { phase: 'PLANNING' },
			actions: [[action({ type: 'ban', actorCellId: 2, isInProgress: true })]],
		});

		expect(summary.myTurn).toBeNull();
	});
});
