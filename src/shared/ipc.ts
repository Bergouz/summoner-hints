import type { ChampionData } from './champions';
import type { ClientState } from './clientState';
import type { HoverResult } from './hover';

export const IPC = {
	getClientState: 'client-state:get',
	clientStateChanged: 'client-state:changed',
	getChampionData: 'champion-data:get',
	championDataChanged: 'champion-data:changed',
	hoverChampion: 'champ-select:hover',
} as const;

// What the preload script exposes to the window as `window.summonerHints`.
export type SummonerHintsApi = {
	getClientState: () => Promise<ClientState>;
	onClientState: (listener: (state: ClientState) => void) => () => void;
	getChampionData: () => Promise<ChampionData>;
	onChampionData: (listener: (data: ChampionData) => void) => () => void;
	hoverChampion: (championId: number) => Promise<HoverResult>;
};
