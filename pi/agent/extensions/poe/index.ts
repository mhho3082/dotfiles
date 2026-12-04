import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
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

type PoeModel = {
	id: string;
	name: string;
	reasoning: boolean;
	input: ("text" | "image")[];
	cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
	contextWindow: number;
	maxTokens: number;
};

function normalizeModel(raw: unknown): PoeModel | null {
	if (!raw || typeof raw !== "object") return null;
	const candidate = raw as {
		id?: unknown;
		name?: unknown;
		reasoning?: unknown;
		input?: unknown;
		cost?: unknown;
		contextWindow?: unknown;
		maxTokens?: unknown;
	};
	if (typeof candidate.id !== "string" || candidate.id.length === 0) return null;
	const input =
		Array.isArray(candidate.input) && candidate.input.every((item) => item === "text" || item === "image")
			? (candidate.input as ("text" | "image")[])
			: ["text"];
	const cost =
		candidate.cost &&
		typeof candidate.cost === "object" &&
		typeof (candidate.cost as { input?: unknown }).input === "number" &&
		typeof (candidate.cost as { output?: unknown }).output === "number" &&
		typeof (candidate.cost as { cacheRead?: unknown }).cacheRead === "number" &&
		typeof (candidate.cost as { cacheWrite?: unknown }).cacheWrite === "number"
			? (candidate.cost as { input: number; output: number; cacheRead: number; cacheWrite: number })
			: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
	return {
		id: candidate.id,
		name: typeof candidate.name === "string" && candidate.name.length > 0 ? candidate.name : `${candidate.id} (Poe)`,
		reasoning: typeof candidate.reasoning === "boolean" ? candidate.reasoning : false,
		input,
		cost,
		contextWindow: typeof candidate.contextWindow === "number" ? candidate.contextWindow : 128_000,
		maxTokens: typeof candidate.maxTokens === "number" ? candidate.maxTokens : 16_384,
	};
}

async function loadExtraModels(): Promise<PoeModel[]> {
	try {
		const text = await readFile(EXTRA_MODELS_PATH, "utf8");
		const parsed = JSON.parse(text) as unknown;
		const rawModels = Array.isArray(parsed)
			? parsed
			: parsed && typeof parsed === "object" && Array.isArray((parsed as { models?: unknown }).models)
				? (parsed as { models: unknown[] }).models
				: [];
		if (rawModels.length === 0 && parsed && typeof parsed === "object") {
			console.warn(`[poe-pi] ${EXTRA_MODELS_PATH} must be an array or { "models": [...] }`);
		}
		return rawModels.map(normalizeModel).filter((model): model is PoeModel => model !== null);
	} catch (error) {
		if (error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ENOENT") {
			return [];
		}
		console.warn(`[poe-pi] could not read or parse ${EXTRA_MODELS_PATH}: ${error instanceof Error ? error.message : String(error)}`);
		return [];
	}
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
	const extraModels = await loadExtraModels();
	pi.registerProvider("poe", {
		name: "Poe",
		baseUrl: POE_API_BASE,
		apiKey: "$POE_API_KEY",
		api: "openai-responses",
		authHeader: true,
		refreshModels: async () => extraModels,
		oauth: {
			name: "Poe",
			login: loginPoe,
			refreshToken: refreshPoeToken,
			getApiKey: (credentials) => credentials.access,
		},
	});
}
