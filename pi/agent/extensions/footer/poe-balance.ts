import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

const POE_BALANCE_URL = "https://api.poe.com/usage/current_balance";
const POE_BALANCE_REFRESH_INTERVAL_MS = 60_000;
const POE_BALANCE_EVENT_REFRESH_COOLDOWN_MS = 10_000;

type PoeBalanceResponse = {
	total_balance_usd?: unknown;
};

function parseBalance(value: unknown): number | null {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string") {
		const parsed = Number(value);
		if (Number.isFinite(parsed)) return parsed;
	}
	return null;
}

async function fetchPoePointBalance(
	apiKey: string,
	signal: AbortSignal | undefined,
): Promise<number> {
	const response = await fetch(POE_BALANCE_URL, {
		signal,
		headers: {
			Authorization: `Bearer ${apiKey}`,
		},
	});

	if (!response.ok) {
		throw new Error(
			`Poe total balance fetch failed: ${response.status} ${await response.text()}`,
		);
	}

	const parsed = (await response.json()) as unknown;
	if (!parsed || typeof parsed !== "object") {
		throw new Error("Poe total balance response was not an object");
	}

	const balance = parseBalance(
		(parsed as PoeBalanceResponse).total_balance_usd,
	);
	if (balance == null) {
		throw new Error(
			"Poe total balance response did not include total_balance_usd",
		);
	}

	return balance;
}

async function getPoeApiKey(
	ctx: ExtensionContext,
): Promise<string | undefined> {
	const auth = await ctx.modelRegistry.getProviderAuth("poe");
	if (auth?.auth.apiKey) return auth.auth.apiKey;

	const env = (globalThis as { process?: { env?: NodeJS.ProcessEnv } }).process
		?.env;
	return env?.POE_API_KEY;
}

export function formatPoePointBalance(balance: number): string {
	return `($${balance.toLocaleString(undefined, {
		maximumFractionDigits: 2,
		minimumFractionDigits: 2,
	})} rem.)`;
}

export function createPoePointBalanceTracker(
	ctx: ExtensionContext,
	requestRender: () => void,
) {
	let balance: number | undefined;
	let refreshInFlight = false;
	let enabled = false;
	let timer: ReturnType<typeof setInterval> | undefined;
	let refreshTimeout: ReturnType<typeof setTimeout> | undefined;
	let lastRefreshAttemptAt = 0;
	let refreshQueued = false;
	let lastError: string | undefined;

	function clearRefreshTimeout() {
		if (refreshTimeout) clearTimeout(refreshTimeout);
		refreshTimeout = undefined;
	}

	function scheduleRefresh(delayMs: number) {
		if (!enabled) return;
		if (refreshTimeout) return;
		refreshTimeout = setTimeout(() => {
			refreshTimeout = undefined;
			void refresh();
		}, delayMs);
	}

	function requestRefresh(force = false) {
		if (!enabled) return;
		if (refreshInFlight) {
			refreshQueued = true;
			return;
		}

		const now = Date.now();
		const elapsed = now - lastRefreshAttemptAt;
		if (
			force ||
			lastRefreshAttemptAt === 0 ||
			elapsed >= POE_BALANCE_EVENT_REFRESH_COOLDOWN_MS
		) {
			clearRefreshTimeout();
			scheduleRefresh(0);
			return;
		}

		scheduleRefresh(POE_BALANCE_EVENT_REFRESH_COOLDOWN_MS - elapsed);
	}

	async function refresh() {
		if (!enabled || refreshInFlight) return;
		refreshInFlight = true;
		clearRefreshTimeout();
		refreshQueued = false;

		try {
			const apiKey = await getPoeApiKey(ctx);
			if (!apiKey) return;

			lastRefreshAttemptAt = Date.now();
			const nextBalance = await fetchPoePointBalance(apiKey, ctx.signal);
			if (!enabled) return;
			if (nextBalance !== balance) {
				balance = nextBalance;
				requestRender();
			}
			lastError = undefined;
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (message !== lastError) {
				lastError = message;
				console.warn(`[poe-pi] could not fetch Poe total balance: ${message}`);
			}
		} finally {
			refreshInFlight = false;
			if (refreshQueued) requestRefresh();
		}
	}

	function setEnabled(nextEnabled: boolean) {
		if (enabled === nextEnabled) return;
		enabled = nextEnabled;

		if (!enabled) {
			if (timer) clearInterval(timer);
			timer = undefined;
			clearRefreshTimeout();
			refreshQueued = false;
			return;
		}

		requestRefresh(true);
		timer = setInterval(() => {
			requestRefresh();
		}, POE_BALANCE_REFRESH_INTERVAL_MS);
	}

	function dispose() {
		enabled = false;
		if (timer) clearInterval(timer);
		timer = undefined;
		clearRefreshTimeout();
		refreshQueued = false;
	}

	function getBalance() {
		return balance;
	}

	return {
		setEnabled,
		getBalance,
		requestRefresh,
		dispose,
	};
}
