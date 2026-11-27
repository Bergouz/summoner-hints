import {
	championImageUrl,
	type ChampionStatus,
	type ChampionTile,
} from '../../shared/champions';

const tileStyles: Record<ChampionStatus, string> = {
	available: '',
	declared: 'opacity-70 grayscale',
	banned: 'ring-2 ring-red-600',
	picked: 'opacity-40 grayscale',
};

// onSelect is null when a click can't hover anything right now. Available and declared
// tiles click; banned and picked don't.
export function ChampionGrid({
	tiles,
	version,
	onSelect,
}: {
	tiles: ChampionTile[];
	version: string;
	onSelect: ((championId: number) => void) | null;
}) {
	return (
		<ul className="grid grid-cols-5 gap-2">
			{tiles.map(({ champion, status }) => {
				const clickable =
					onSelect !== null && (status === 'available' || status === 'declared');
				return (
					<li key={champion.id}>
						<button
							type="button"
							disabled={!clickable}
							onClick={() => onSelect?.(champion.id)}
							className="group flex w-full flex-col items-center gap-1 enabled:cursor-pointer disabled:cursor-default"
							title={`${champion.name}${status === 'available' ? '' : ` (${status})`}`}
						>
							<div
								className={`relative overflow-hidden rounded transition group-enabled:group-hover:ring-2 group-enabled:group-hover:ring-amber-400 ${tileStyles[status]}`}
							>
								<img
									src={championImageUrl(version, champion)}
									alt={champion.name}
									className="block size-14"
								/>
								{status === 'banned' && (
									<div className="absolute inset-0 bg-red-600/45" />
								)}
							</div>
							<span className="w-full truncate text-center text-xs text-slate-300">
								{champion.name}
							</span>
						</button>
					</li>
				);
			})}
		</ul>
	);
}
