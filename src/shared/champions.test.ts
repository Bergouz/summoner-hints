import { describe, expect, it } from 'vitest';
import { championTiles, type Champion } from './champions';
import type { ChampSelectAction, ChampSelectSession } from './clientState';

const ahri: Champion = { id: 103, name: 'Ahri', imageFile: 'Ahri.png' };
const garen: Champion = { id: 86, name: 'Garen', imageFile: 'Garen.png' };
const jinx: Champion = { id: 222, name: 'Jinx', imageFile: 'Jinx.png' };
const lux: Champion = { id: 99, name: 'Lux', imageFile: 'Lux.png' };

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

function session(actions: ChampSelectAction[]): ChampSelectSession {
	return {
		localPlayerCellId: 0,
		myTeam: [],
		theirTeam: [],
		actions: [actions],
		timer: { phase: 'BAN_PICK' },
	};
}

describe('championTiles', () => {
	it('hides champions that are not pickable', () => {
		const tiles = championTiles([ahri, garen], session([]), [103]);
		expect(tiles.map((tile) => tile.champion.name)).toEqual(['Ahri']);
	});

	it('marks locked bans as banned and locked picks as picked', () => {
		const tiles = championTiles(
			[ahri, garen, jinx, lux],
			session([
				action({ type: 'ban', championId: 86, completed: true }),
				action({ type: 'pick', championId: 222, completed: true }),
			]),
			[103, 86, 222, 99]
		);

		expect(tiles.map((tile) => [tile.champion.name, tile.status])).toEqual([
			['Ahri', 'available'],
			['Garen', 'banned'],
			['Jinx', 'picked'],
			['Lux', 'available'],
		]);
	});

	it('marks declared champions only while they are still available', () => {
		const tiles = championTiles(
			[ahri, garen],
			session([action({ type: 'ban', championId: 86, completed: true })]),
			[103, 86],
			new Set([103, 86])
		);
		expect(tiles.map((tile) => tile.status)).toEqual(['declared', 'banned']);
	});

	it('ignores hovers that are not locked in', () => {
		const tiles = championTiles(
			[lux],
			session([action({ type: 'pick', championId: 99, isInProgress: true })]),
			[99]
		);
		expect(tiles[0].status).toBe('available');
	});
});
