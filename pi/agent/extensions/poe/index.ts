import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import type { OAuthCredentials, OAuthLoginCallbacks } from "@earendil-works/pi-ai";

const POE_CLIENT_ID = "client_0098d990956942b2b54c0842d2b24bc7";
const POE_AUTH_URL = "https://poe.com/oauth/authorize";
const POE_TOKEN_URL = "https://api.poe.com/token";
const POE_API_BASE = "https://api.poe.com/v1";
const REDIRECT_URI = "http://127.0.0.1:8765/callback";
const OAUTH_SCOPES = ["apikey:create"];
const CALLBACK_TIMEOUT_MS = 5 * 60 * 1000;
const EXTRA_MODELS_PATH = join(homedir(), ".pi", "agent", "poe-models.json");
const DONE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Poe sign-in</title>
<style>
	:root {
		color-scheme: light dark;
		--background: #ffffff;
		--text: #000000;
	}

	@media (prefers-color-scheme: dark) {
		:root {
			--background: #000000;
			--text: #ffffff;
		}
	}

	html,
	body {
		min-height: 100%;
	}

	body {
		margin: 0;
		box-sizing: border-box;
		min-height: 100vh;
		padding: 2rem;
		display: grid;
		place-items: center;
		background: var(--background);
		color: var(--text);
		font-family: system-ui, sans-serif;
		line-height: 1.5;
	}

	main {
		box-sizing: border-box;
		width: min(100%, 28rem);
	}

	h1 {
		margin: 0 0 0.5rem;
		font-size: 1.5rem;
	}

	p {
		margin: 0;
	}
</style>
</head>
<body>
<main>
<h1>Poe sign-in finished</h1>
<p>You can close this tab and return to your Pi agent.</p>
</main>
</body>
</html>`;

type PoeApi = "openai-responses" | "openai-completions" | "anthropic-messages";

type PoeModel = {
	id: string;
	name: string;
	api?: PoeApi;
	reasoning: boolean;
	input: ("text" | "image")[];
	cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
	contextWindow: number;
	maxTokens: number;
};

type PoeModelsResponse = {
	data: unknown[];
};

function parseNumber(value: unknown): number | null {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string") {
		const parsed = Number(value);
		if (Number.isFinite(parsed)) return parsed;
	}
	return null;
}

function perTokenToPerMillion(value: unknown): number {
	// Poe's pricing values are returned as $/token, while Pi stores model costs as $/1M tokens.
	return (parseNumber(value) ?? 0) * 1_000_000;
}

function normalizeModel(raw: unknown): PoeModel | null {
	if (!raw || typeof raw !== "object") return null;
	const candidate = raw as {
		id?: unknown;
		reasoning?: unknown;
		architecture?: { input_modalities?: unknown };
		pricing?: {
			prompt?: unknown;
			completion?: unknown;
			input_cache_read?: unknown;
			input_cache_write?: unknown;
		} | null;
		context_window?: {
			context_length?: unknown;
			max_output_tokens?: unknown;
		} | null;
		context_length?: unknown;
		metadata?: { display_name?: unknown };
		supported_endpoints?: unknown;
		parameters?: { name?: unknown }[];
	};
	const supportedEndpoints = Array.isArray(candidate.supported_endpoints)
		? candidate.supported_endpoints.filter((endpoint): endpoint is string => typeof endpoint === "string")
		: [];
	if (typeof candidate.id !== "string" || candidate.id.length === 0) return null;

	const endpointInput = Array.isArray(candidate.architecture?.input_modalities)
		? candidate.architecture.input_modalities.filter((item): item is "text" | "image" => item === "text" || item === "image")
		: [];
	const reasoningParameters = Array.isArray(candidate.parameters)
		&& candidate.parameters.some((parameter) => parameter?.name === "reasoning_effort" || parameter?.name === "thinking_level");

	return {
		id: candidate.id,
		name:
			typeof candidate.metadata?.display_name === "string" && candidate.metadata.display_name.length > 0
				? candidate.metadata.display_name
				: `${candidate.id} (Poe)`,
		api: selectPoeApi(supportedEndpoints),
		reasoning: candidate.reasoning != null || reasoningParameters,
		input: endpointInput.length > 0 ? endpointInput : ["text"],
		cost: {
			input: perTokenToPerMillion(candidate.pricing?.prompt),
			output: perTokenToPerMillion(candidate.pricing?.completion),
			cacheRead: perTokenToPerMillion(candidate.pricing?.input_cache_read),
			cacheWrite: perTokenToPerMillion(candidate.pricing?.input_cache_write),
		},
		contextWindow: parseNumber(candidate.context_window?.context_length) ?? parseNumber(candidate.context_length) ?? 128_000,
		maxTokens: parseNumber(candidate.context_window?.max_output_tokens) ?? 16_384,
	};
}

function selectPoeApi(supportedEndpoints: readonly string[]): PoeApi | undefined {
	if (supportedEndpoints.includes("/v1/responses")) return "openai-responses";
	if (supportedEndpoints.includes("/v1/messages")) return "anthropic-messages";
	if (supportedEndpoints.includes("/v1/chat/completions")) return "openai-completions";
	return undefined;
}

function extractPoeModels(parsed: unknown): PoeModel[] {
	const rawModels = parsed && typeof parsed === "object" && Array.isArray((parsed as PoeModelsResponse).data)
		? (parsed as PoeModelsResponse).data
		: [];
	if (rawModels.length === 0 && parsed && typeof parsed === "object") {
		console.warn(`[poe-pi] ${EXTRA_MODELS_PATH} must be a /v1/models response object with a { "data": [...] } array`);
	}
	return rawModels.map(normalizeModel).filter((model): model is PoeModel => model !== null);
}

async function loadExtraModels(): Promise<PoeModel[]> {
	try {
		const text = await readFile(EXTRA_MODELS_PATH, "utf8");
		return extractPoeModels(JSON.parse(text) as unknown);
	} catch (error) {
		if (error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ENOENT") {
			return [];
		}
		console.warn(`[poe-pi] could not read or parse ${EXTRA_MODELS_PATH}: ${error instanceof Error ? error.message : String(error)}`);
		return [];
	}
}

function getPoeModelIds(models: readonly PoeModel[]): string[] {
	return models.map((model) => model.id);
}

function formatPoeModelDiff(currentIds: readonly string[], nextIds: readonly string[]): string {
	const currentSet = new Set(currentIds);
	const nextSet = new Set(nextIds);
	const added = nextIds.filter((id) => !currentSet.has(id));
	const removed = currentIds.filter((id) => !nextSet.has(id));
	return [
		"Add:",
		...(added.length === 0 ? ["  none"] : added.map((id) => `  + ${id}`)),
		"Remove:",
		...(removed.length === 0 ? ["  none"] : removed.map((id) => `  - ${id}`)),
	].join("\n");
}

async function fetchPoeModels(apiKey: string, signal?: AbortSignal): Promise<unknown> {
	const response = await fetch(`${POE_API_BASE}/models`, {
		signal,
		headers: {
			Authorization: `Bearer ${apiKey}`,
		},
	});
	if (!response.ok) {
		throw new Error(`Poe model fetch failed: ${response.status} ${await response.text()}`);
	}
	return await response.json();
}

async function savePoeModelsFile(parsed: unknown): Promise<void> {
	await mkdir(join(homedir(), ".pi", "agent"), { recursive: true });
	await writeFile(EXTRA_MODELS_PATH, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
}

async function reloadPoeModels(ctx: ExtensionCommandContext): Promise<void> {
	const result = await ctx.modelRegistry.refresh({ providers: ["poe"], allowNetwork: false });
	const error = result.errors.get("poe");
	if (error) throw error;
}

async function generatePKCE(): Promise<{ verifier: string; challenge: string }> {
	const bytes = new Uint8Array(32);
	crypto.getRandomValues(bytes);
	const verifier = btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
	const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
	const challenge = btoa(String.fromCharCode(...new Uint8Array(hash)))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
	return { verifier, challenge };
}

async function loginPoe(callbacks: OAuthLoginCallbacks): Promise<OAuthCredentials> {
	const { verifier, challenge } = await generatePKCE();
	const state = crypto.randomUUID();
	const authParams = new URLSearchParams({
		client_id: POE_CLIENT_ID,
		redirect_uri: REDIRECT_URI,
		response_type: "code",
		scope: OAUTH_SCOPES.join(" "),
		code_challenge: challenge,
		code_challenge_method: "S256",
		state,
	});

	const callbackServer = await startCallbackServer(state);
	callbacks.onAuth({ url: `${POE_AUTH_URL}?${authParams.toString()}` });

	try {
		const code = callbackServer
			? await callbackServer.waitForCode()
			: await waitForPasteback(callbacks, state, `Port ${new URL(REDIRECT_URI).port} is in use`);

		const tokenResponse = await fetch(POE_TOKEN_URL, {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				grant_type: "authorization_code",
				client_id: POE_CLIENT_ID,
				code,
				redirect_uri: REDIRECT_URI,
				code_verifier: verifier,
			}).toString(),
		});

		if (!tokenResponse.ok) {
			throw new Error(`Poe token exchange failed: ${tokenResponse.status} ${await tokenResponse.text()}`);
		}

		const data = (await tokenResponse.json()) as {
			api_key: string;
			api_key_expires_in: number | null;
		};

		return {
			refresh: "",
			access: data.api_key,
			expires: data.api_key_expires_in == null ? Number.MAX_SAFE_INTEGER : Date.now() + data.api_key_expires_in * 1000 - 60_000,
		};
	} finally {
		callbackServer?.close();
	}
}

async function refreshPoeToken(credentials: OAuthCredentials, _signal: AbortSignal): Promise<OAuthCredentials> {
	if (credentials.access && credentials.expires > Date.now()) return credentials;
	throw new Error("Poe API keys do not refresh automatically. Run /login poe again to obtain a new key.");
}

async function waitForPasteback(callbacks: OAuthLoginCallbacks, expectedState: string, reason: string): Promise<string> {
	const callbackUrl = await callbacks.onPrompt({
		message: `${reason} - paste the full callback URL from your browser:`,
	});
	const params = new URL(callbackUrl).searchParams;
	if (params.get("state") !== expectedState) {
		throw new Error("OAuth state mismatch - possible CSRF attack, aborting");
	}
	const code = params.get("code");
	if (!code) throw new Error("No authorization code found in callback URL");
	return code;
}

function startCallbackServer(expectedState: string): Promise<{ waitForCode(): Promise<string>; close(): void } | null> {
	return new Promise((resolve) => {
		const url = new URL(REDIRECT_URI);
		const port = Number(url.port);
		const hostname = url.hostname;
		const callbackPath = url.pathname;
		let resolveCode: (code: string) => void = () => {};
		let rejectCode: (error: Error) => void = () => {};
		const codePromise = new Promise<string>((resolveCodeInner, rejectCodeInner) => {
			resolveCode = resolveCodeInner;
			rejectCode = rejectCodeInner;
		});
		const server = createServer((req, res) => {
			if (!req.url) {
				res.writeHead(400).end();
				return;
			}
			const requestUrl = new URL(req.url, `http://${hostname}:${port}`);
			if (requestUrl.pathname !== callbackPath) {
				res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
				return;
			}
			const params = requestUrl.searchParams;
			const error = params.get("error");
			if (error) {
				res.writeHead(400, { "Content-Type": "text/html" }).end(DONE_HTML);
				rejectCode(new Error(`Poe authorization error: ${error}${params.get("error_description") ? ` - ${params.get("error_description")}` : ""}`));
				return;
			}
			if (params.get("state") !== expectedState) {
				res.writeHead(400, { "Content-Type": "text/plain" }).end("State mismatch");
				rejectCode(new Error("OAuth state mismatch - possible CSRF attack, aborting"));
				return;
			}
			const code = params.get("code");
			if (!code) {
				res.writeHead(400, { "Content-Type": "text/plain" }).end("Missing code");
				rejectCode(new Error("No authorization code in callback"));
				return;
			}
			res.writeHead(200, { "Content-Type": "text/html" }).end(DONE_HTML);
			resolveCode(code);
		});
		const onError = () => {
			server.off("listening", onListening);
			resolve(null);
		};
		const onListening = () => {
			server.off("error", onError);
			server.on("error", (error) => rejectCode(error instanceof Error ? error : new Error(String(error))));
			resolve({
				waitForCode: () =>
					new Promise<string>((resolveCodeWait, rejectCodeWait) => {
						const timer = setTimeout(
							() => rejectCode(new Error(`OAuth callback timed out after ${CALLBACK_TIMEOUT_MS / 1000}s`)),
							CALLBACK_TIMEOUT_MS,
						);
						codePromise.then(
							(code) => {
								clearTimeout(timer);
								resolveCodeWait(code);
							},
							(error) => {
								clearTimeout(timer);
								rejectCodeWait(error);
							},
						);
					}),
				close: () => {
					server.close();
					server.closeAllConnections?.();
				},
			});
		};
		server.once("error", onError);
		server.once("listening", onListening);
		server.listen(port, hostname);
	});
}

export default async function (pi: ExtensionAPI) {
	pi.registerProvider("poe", {
		name: "Poe",
		baseUrl: POE_API_BASE,
		apiKey: "$POE_API_KEY",
		api: "openai-completions",
		authHeader: true,
		refreshModels: loadExtraModels,
		oauth: {
			name: "Poe",
			login: loginPoe,
			refreshToken: refreshPoeToken,
			getApiKey: (credentials) => credentials.access,
		},
	});

	pi.registerCommand("poe-sync-models", {
		description: "Fetch Poe model IDs from /v1/models",
		handler: async (_args, ctx) => {
			const auth = await ctx.modelRegistry.getProviderAuth("poe");
			if (!auth?.auth.apiKey) {
				ctx.ui.notify("Run /login poe first to sync Poe models.", "warning");
				return;
			}

			const fetched = await fetchPoeModels(auth.auth.apiKey, ctx.signal);
			const nextModels = extractPoeModels(fetched);
			const nextIds = getPoeModelIds(nextModels);
			const fileExists = existsSync(EXTRA_MODELS_PATH);

			if (fileExists) {
				const currentModels = await loadExtraModels();
				const currentIds = getPoeModelIds(currentModels);
				const confirmed = await ctx.ui.confirm("Update Poe models?", `${formatPoeModelDiff(currentIds, nextIds)}\n\nUpdate ${EXTRA_MODELS_PATH}?`);
				if (!confirmed) return;
			}

			await savePoeModelsFile(fetched);
			await reloadPoeModels(ctx);
			ctx.ui.notify("Poe models reloaded.", "info");
		},
	});

	pi.on("session_start", (event, ctx) => {
		if (event.reason !== "startup" || existsSync(EXTRA_MODELS_PATH)) return;
		if (!ctx.modelRegistry.getProviderAuthStatus("poe").configured) return;
		ctx.ui.notify(`Poe model cache is missing. Run /poe-sync-models to create ${EXTRA_MODELS_PATH}.`, "warning");
	});
}
