import { Agent, request } from 'node:https';
import WebSocket from 'ws';
import type { ClientState } from '../../shared/clientState';
import { checkHover, type HoverResult } from '../../shared/hover';
import {
	SUBSCRIBE_MESSAGE,
	updateFromSocketMessage,
	type ChampSelectUpdate,
} from './events';
import { readLockfile, type LcuCredentials } from './lockfile';

const POLL_INTERVAL_MS = 2000;

// The client signs its own certificate. Only connections made with this agent (and the
// socket options below) skip verification, and both only ever target 127.0.0.1.
const localClientAgent = new Agent({ rejectUnauthorized: false });

function authHeader(credentials: LcuCredentials): string {
	return 'Basic ' + Buffer.from(`riot:${credentials.password}`).toString('base64');
}

function lcuRequest(
	credentials: LcuCredentials,
	path: string,
	options: { method?: 'GET' | 'PATCH'; json?: unknown } = {}
): Promise<{ statusCode: number; body: string }> {
	const payload = options.json === undefined ? null : JSON.stringify(options.json);
	return new Promise((resolve, reject) => {
		const req = request(
			{
				host: '127.0.0.1',
				port: credentials.port,
				path,
				method: options.method ?? 'GET',
				headers: {
					Authorization: authHeader(credentials),
					...(payload ? { 'Content-Type': 'application/json' } : {}),
				},
				agent: localClientAgent,
			},
			(res) => {
				let body = '';
				res.setEncoding('utf8');
				res.on('data', (chunk) => (body += chunk));
				res.on('end', () => resolve({ statusCode: res.statusCode ?? 0, body }));
			}
		);
		req.on('error', reject);
		req.end(payload ?? undefined);
	});
}

async function getChampSelectSnapshot(
	credentials: LcuCredentials
): Promise<ChampSelectUpdate> {
	const { statusCode, body } = await lcuRequest(
		credentials,
		'/lol-champ-select/v1/session'
	);
	if (statusCode === 200) {
		return { type: 'session', session: JSON.parse(body) };
	}
	// 404 is how the client says "not in Champion Select".
	if (statusCode === 404) {
		return { type: 'ended' };
	}
	throw new Error(`Snapshot request failed with ${statusCode}: ${body}`);
}

async function getPickableChampionIds(credentials: LcuCredentials): Promise<number[]> {
	const { statusCode, body } = await lcuRequest(
		credentials,
		'/lol-champ-select/v1/pickable-champion-ids'
	);
	if (statusCode !== 200) {
		throw new Error(`Pickable champions request failed with ${statusCode}: ${body}`);
	}
	return JSON.parse(body) as number[];
}

export class LcuWatcher {
	private state: ClientState = { status: 'client-closed' };
	private socket: WebSocket | null = null;
	// The connected client's credentials; null while no socket is open.
	private credentials: LcuCredentials | null = null;
	private pollTimer: NodeJS.Timeout | null = null;
	private stopped = false;
	// Increases with every new Champion Select, so a late answer from an older one is ignored.
	private champSelectRound = 0;

	constructor(
		private readonly leagueDir: string,
		private readonly onChange: (state: ClientState) => void
	) {}

	getState(): ClientState {
		return this.state;
	}

	start(): void {
		this.stopped = false;
		void this.poll();
	}

	stop(): void {
		this.stopped = true;
		if (this.pollTimer) {
			clearTimeout(this.pollTimer);
		}
		this.socket?.terminate();
	}

	private setState(state: ClientState): void {
		this.state = state;
		this.onChange(state);
	}

	private schedulePoll(): void {
		if (!this.stopped) {
			this.pollTimer = setTimeout(() => void this.poll(), POLL_INTERVAL_MS);
		}
	}

	private async poll(): Promise<void> {
		let credentials: LcuCredentials | null;
		try {
			credentials = await readLockfile(this.leagueDir);
		} catch (error) {
			console.error('[lcu] Could not read the lockfile:', error);
			this.schedulePoll();
			return;
		}

		if (!credentials) {
			if (this.state.status !== 'client-closed') {
				this.setState({ status: 'client-closed' });
			}
			this.schedulePoll();
			return;
		}

		this.connect(credentials);
	}

	private applyUpdate(update: ChampSelectUpdate, credentials: LcuCredentials): void {
		if (update.type === 'ended') {
			this.setState({ status: 'waiting' });
			return;
		}

		if (this.state.status === 'champ-select') {
			this.setState({ ...this.state, session: update.session });
			return;
		}

		// A new Champion Select: ask the client which champions can be picked in it.
		const round = ++this.champSelectRound;
		this.setState({
			status: 'champ-select',
			session: update.session,
			pickableChampionIds: null,
		});
		getPickableChampionIds(credentials)
			.then((ids) => {
				if (this.state.status === 'champ-select' && round === this.champSelectRound) {
					this.setState({ ...this.state, pickableChampionIds: ids });
				}
			})
			.catch((error) => {
				console.error('[lcu] Could not get pickable champions:', error);
			});
	}

	// Never sends `completed`, so the client only hovers and never locks in.
	// allChampionIds (from Data Dragon) is the ban list; null while it is still loading.
	async hover(championId: number, allChampionIds: number[] | null): Promise<HoverResult> {
		const check = checkHover(this.state, championId, allChampionIds);
		const credentials = this.credentials;
		if (!check.ok || !credentials) {
			const reason = check.ok ? 'no client connection' : check.reason;
			console.warn(`[lcu] Hover of champion ${championId} not sent: ${reason}`);
			return { ok: false, reason };
		}

		const { actionId, type } = check.target;
		try {
			const { statusCode, body } = await lcuRequest(
				credentials,
				`/lol-champ-select/v1/session/actions/${actionId}`,
				{ method: 'PATCH', json: { championId } }
			);
			if (statusCode >= 200 && statusCode < 300) {
				return { ok: true };
			}
			const reason = `client refused ${type} hover with ${statusCode}: ${body}`;
			console.warn(`[lcu] Hover of champion ${championId} failed: ${reason}`);
			return { ok: false, reason };
		} catch (error) {
			console.error(`[lcu] Hover of champion ${championId} failed:`, error);
			return { ok: false, reason: String(error) };
		}
	}

	private connect(credentials: LcuCredentials): void {
		// Set once an event arrives, so a slower snapshot can't overwrite newer data.
		let eventSeen = false;

		const socket = new WebSocket(`wss://127.0.0.1:${credentials.port}/`, {
			headers: { Authorization: authHeader(credentials) },
			rejectUnauthorized: false,
		});
		this.socket = socket;

		socket.on('open', () => {
			this.credentials = credentials;
			socket.send(SUBSCRIBE_MESSAGE);
			getChampSelectSnapshot(credentials)
				.then((snapshot) => {
					if (!eventSeen) {
						this.applyUpdate(snapshot, credentials);
					}
				})
				.catch((error) => {
					console.error('[lcu] Snapshot failed, reconnecting:', error);
					socket.terminate();
				});
		});

		socket.on('message', (data) => {
			const update = updateFromSocketMessage(data.toString());
			if (update) {
				eventSeen = true;
				this.applyUpdate(update, credentials);
			}
		});

		socket.on('error', (error) => {
			console.error('[lcu] Socket error:', error.message);
		});

		// Fires after errors too. Drop any old Champion Select data and look for the client again.
		socket.on('close', () => {
			this.socket = null;
			this.credentials = null;
			if (this.state.status !== 'client-closed') {
				this.setState({ status: 'client-closed' });
			}
			this.schedulePoll();
		});
	}
}
