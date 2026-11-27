import { championTiles, type Champion } from '../../shared/champions';
import { summarizeSession, type ClientState } from '../../shared/clientState';
import {
	declaredChampionIds,
	hoverTarget,
	isBanning,
	shownChampionIds,
} from '../../shared/hover';
import { ChampionGrid } from './ChampionGrid';
import { useLiveValue } from './useLiveValue';

const api = window.summonerHints;

function StatusMessage({ text }: { text: string }) {
	return (
		<div className="flex h-screen items-center justify-center p-6 text-center text-slate-400">
			{text}
		</div>
	);
}

type ChampSelectViewProps = {
	state: Extract<ClientState, { status: 'champ-select' }>;
	champions: Champion[];
	version: string;
};

// The result is ignored: refusals are logged by the main process, and the next state
// update already shows why (for example a champion that was just locked in).
function hover(championId: number): void {
	void api.hoverChampion(championId);
}

function ChampSelectView({ state, champions, version }: ChampSelectViewProps) {
	const { session } = state;
	const summary = summarizeSession(session);
	const target = hoverTarget(session);
	const banning = isBanning(session);
	const shownIds = shownChampionIds(
		state,
		champions.map((champion) => champion.id)
	);
	const declared = banning ? declaredChampionIds(session) : new Set<number>();
	const turnText = summary.myTurn ? `Your turn to ${summary.myTurn}` : 'Not your turn';

	return (
		<div className="flex flex-col gap-4 p-4">
			<header className="flex items-baseline justify-between">
				<h1 className="text-lg font-semibold">Champion Select</h1>
				<span
					className={summary.myTurn ? 'font-semibold text-amber-400' : 'text-slate-400'}
				>
					{turnText}
				</span>
			</header>
			<p className="text-sm text-slate-400">
				Bans: {summary.bans} · Picks: {summary.picks}
			</p>
			{shownIds ? (
				<ChampionGrid
					tiles={championTiles(champions, session, shownIds, declared)}
					version={version}
					onSelect={target ? hover : null}
				/>
			) : (
				<p className="text-slate-400">Loading your champions…</p>
			)}
		</div>
	);
}

export function App() {
	const state = useLiveValue(api.getClientState, api.onClientState);
	const championData = useLiveValue(api.getChampionData, api.onChampionData);

	if (!state || !championData) {
		return <StatusMessage text="Starting…" />;
	}
	if (championData.status === 'loading') {
		return <StatusMessage text="Downloading champion data…" />;
	}
	if (championData.status === 'error') {
		return <StatusMessage text={championData.message} />;
	}
	if (state.status === 'client-closed') {
		return <StatusMessage text="League client is closed" />;
	}
	if (state.status === 'waiting') {
		return <StatusMessage text="Waiting for champion select" />;
	}
	return (
		<ChampSelectView
			state={state}
			champions={championData.champions}
			version={championData.version}
		/>
	);
}
