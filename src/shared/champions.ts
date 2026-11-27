import type { ChampSelectSession } from './clientState';

export type Champion = {
	id: number;
	name: string;
	imageFile: string;
};

export type ChampionData =
	| { status: 'loading' }
	| { status: 'ready'; version: string; champions: Champion[] }
	| { status: 'error'; message: string };

// 'declared' = available, but a teammate (or the player) declared it as their pick.
export type ChampionStatus = 'available' | 'declared' | 'banned' | 'picked';

export type ChampionTile = {
	champion: Champion;
	status: ChampionStatus;
};

export const CHAMPION_IMAGE_SCHEME = 'champ-img';

export function championImageUrl(version: string, champion: Champion): string {
	return `${CHAMPION_IMAGE_SCHEME}://cache/${version}/${champion.imageFile}`;
}

// Only locked-in actions count; hovers don't mark a champion as banned or picked.
export function championStatus(
	session: ChampSelectSession,
	championId: number
): Exclude<ChampionStatus, 'declared'> {
	const done = session.actions
		.flat()
		.filter((action) => action.completed && action.championId === championId);
	if (done.some((action) => action.type === 'pick')) {
		return 'picked';
	}
	if (done.some((action) => action.type === 'ban')) {
		return 'banned';
	}
	return 'available';
}

// shownChampionIds is whichever list the grid shows. Available champions in
// declaredChampionIds are marked 'declared'.
export function championTiles(
	champions: Champion[],
	session: ChampSelectSession,
	shownChampionIds: number[],
	declaredChampionIds: Set<number> = new Set()
): ChampionTile[] {
	const shown = new Set(shownChampionIds);
	return champions
		.filter((champion) => shown.has(champion.id))
		.map((champion) => {
			const status = championStatus(session, champion.id);
			return {
				champion,
				status:
					status === 'available' && declaredChampionIds.has(champion.id)
						? 'declared'
						: status,
			};
		});
}
