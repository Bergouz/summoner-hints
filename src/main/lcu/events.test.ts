import { describe, expect, it } from 'vitest';
import type { ChampSelectSession } from '../../shared/clientState';
import { CHAMP_SELECT_EVENT, updateFromSocketMessage } from './events';

const session: ChampSelectSession = {
	localPlayerCellId: 0,
	actions: [],
	myTeam: [],
	theirTeam: [],
	timer: { phase: 'PLANNING' },
};

function eventMessage(eventType: string, data: unknown): string {
	return JSON.stringify([8, CHAMP_SELECT_EVENT, { eventType, data, uri: '' }]);
}

describe('updateFromSocketMessage', () => {
	it('maps Create and Update to the full session', () => {
		expect(updateFromSocketMessage(eventMessage('Create', session))).toEqual({
			type: 'session',
			session,
		});
		expect(updateFromSocketMessage(eventMessage('Update', session))).toEqual({
			type: 'session',
			session,
		});
	});

	it('maps Delete to ended', () => {
		expect(updateFromSocketMessage(eventMessage('Delete', null))).toEqual({
			type: 'ended',
		});
	});

	it('ignores empty frames and other events', () => {
		expect(updateFromSocketMessage('')).toBeNull();
		expect(
			updateFromSocketMessage(JSON.stringify([8, 'OnJsonApiEvent_other', {}]))
		).toBeNull();
		expect(updateFromSocketMessage(JSON.stringify([0, 'welcome']))).toBeNull();
	});
});
