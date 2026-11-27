import type { SummonerHintsApi } from '../../shared/ipc';

declare global {
	interface Window {
		summonerHints: SummonerHintsApi;
	}
}
