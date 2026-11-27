import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const DEFAULT_LEAGUE_DIR = 'C:\\Riot Games\\League of Legends';

export type LcuCredentials = {
	port: number;
	password: string;
};

// The client writes "name:pid:port:password:protocol" to the lockfile on every launch.
export function parseLockfile(contents: string): LcuCredentials {
	const parts = contents.trim().split(':');
	const port = Number(parts[2]);
	const password = parts[3];

	if (parts.length !== 5 || !Number.isInteger(port) || port <= 0 || !password) {
		throw new Error(`Unexpected lockfile format: "${contents.trim()}"`);
	}

	return { port, password };
}

// Returns null when the client isn't running (no lockfile); other read errors propagate.
export async function readLockfile(leagueDir: string): Promise<LcuCredentials | null> {
	try {
		const contents = await readFile(join(leagueDir, 'lockfile'), 'utf8');
		return parseLockfile(contents);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
			return null;
		}
		throw error;
	}
}
