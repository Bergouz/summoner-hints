import type { ChampSelectSession } from '../../shared/clientState';

export const CHAMP_SELECT_EVENT = 'OnJsonApiEvent_lol-champ-select_v1_session';

// The client's WebSocket speaks WAMP: opcode 5 subscribes, opcode 8 delivers an event.
export const SUBSCRIBE_MESSAGE = JSON.stringify([5, CHAMP_SELECT_EVENT]);

export type ChampSelectUpdate =
	{ type: 'session'; session: ChampSelectSession } | { type: 'ended' };

type ChampSelectEvent = {
	eventType: 'Create' | 'Update' | 'Delete';
	data: ChampSelectSession;
};

// Returns the update for a champ select event, or null for unrelated messages.
export function updateFromSocketMessage(raw: string): ChampSelectUpdate | null {
	if (!raw) {
		return null;
	}

	const message: unknown = JSON.parse(raw);
	if (!Array.isArray(message) || message[0] !== 8 || message[1] !== CHAMP_SELECT_EVENT) {
		return null;
	}

	const event = message[2] as ChampSelectEvent;
	if (event.eventType === 'Delete') {
		return { type: 'ended' };
	}
	return { type: 'session', session: event.data };
}
