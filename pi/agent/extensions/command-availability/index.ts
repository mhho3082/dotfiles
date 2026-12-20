import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

type CommandInfo = {
	name: string;
	purpose: string;
	preferOver?: string;
};

const POTENTIAL_COMMANDS: readonly CommandInfo[] = [
	{ name: "rg", purpose: "search file contents", preferOver: "grep" },
	{ name: "fd", purpose: "find files and directories", preferOver: "find" },
	{ name: "jq", purpose: "query JSON" },
	{ name: "bat", purpose: "view files with formatting", preferOver: "cat" },
	{ name: "eza", purpose: "list directories", preferOver: "ls" },
	{ name: "fzf", purpose: "interactively filter or select" },
	{ name: "zoxide", purpose: "jump to frequently used directories" },
	{ name: "git", purpose: "work with git repositories" },
	{ name: "gh", purpose: "work with GitHub" },
	{ name: "delta", purpose: "review git diffs" },
	{ name: "pandoc", purpose: "convert documents between formats" },
	{ name: "tesseract", purpose: "run OCR on images and scans" },
	{ name: "ocrmypdf", purpose: "add OCR text layers to PDFs" },
	{ name: "pdftotext", purpose: "extract text from PDFs" },
	{ name: "pdfinfo", purpose: "inspect PDF metadata" },
	{ name: "mutool", purpose: "inspect and extract PDF contents" },
	{ name: "ffmpeg", purpose: "convert and process audio or video" },
	{ name: "ffprobe", purpose: "inspect audio and video metadata" },
	{ name: "magick", purpose: "manipulate images", preferOver: "convert" },
	{ name: "convert", purpose: "manipulate images" },
	{ name: "exiftool", purpose: "inspect file and image metadata" },
	{ name: "python", purpose: "run scripts and data-processing tasks" },
	{ name: "python3", purpose: "run scripts and data-processing tasks" },
	{ name: "node", purpose: "run JavaScript tooling and scripts" },
	{ name: "perl", purpose: "run text-processing scripts" },
	{ name: "ruby", purpose: "run scripting tasks" },
	{ name: "sqlite3", purpose: "query SQLite databases" },
	{ name: "curl", purpose: "transfer data over HTTP" },
	{ name: "wget", purpose: "download files from the web" },
	{ name: "tar", purpose: "package and unpack archives" },
	{ name: "unzip", purpose: "extract ZIP archives" },
	{ name: "7z", purpose: "extract and create archives" },
	{ name: "rsync", purpose: "sync files and directories" },
	{ name: "file", purpose: "identify file types" },
	{ name: "top", purpose: "inspect system processes" },
	{ name: "qalc", purpose: "do quick calculations" },
	{ name: "trash", purpose: "send files to the trash" },
	{ name: "xsel", purpose: "access the clipboard" },
];

function shellQuote(value: string): string {
	return `'${value.replace(/'/g, `'"'"'`)}'`;
}

function formatAccessibleCommands(commands: readonly CommandInfo[]): string | undefined {
	if (commands.length === 0) return undefined;
	return [
		"Available command preferences:",
		...commands.map((command) => {
			const preferText = command.preferOver ? `; prefer over ${command.preferOver}` : "";
			return `- ${command.name}: ${command.purpose}${preferText}`;
		}),
		"Use these commands when they fit the task.",
	].join("\n");
}

async function probeAccessibleCommands(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
): Promise<CommandInfo[]> {
	const isWindows = process.platform === "win32";
	const result = await pi.exec(
		isWindows ? "cmd" : "sh",
		isWindows
			? [
				"/d",
				"/s",
				"/c",
				`for %C in (${POTENTIAL_COMMANDS.map((command) => command.name).join(" ")}) do @(where %C >nul 2>&1 && echo %C)`,
			]
			: [
				"-c",
				POTENTIAL_COMMANDS.map((command) => {
					return `if command -v ${command.name} >/dev/null 2>&1; then printf '%s\\n' ${shellQuote(command.name)}; fi`;
				}).join("\n"),
			],
		{
			cwd: ctx.cwd,
			signal: ctx.signal,
			timeout: 2_000,
		},
	);

	const stdout = result.stdout.trim();
	const stderr = result.stderr.trim();

	if (result.code !== 0 && !result.killed && stdout.length === 0 && stderr.length > 0) {
		console.warn(
			`[command-availability] command probe exited with code ${result.code}: ${stderr}`,
		);
	}

	const availableCommandNames = stdout
		.split(/\r?\n/)
		.map((line: string) => line.trim())
		.filter((line: string) => line.length > 0);

	return POTENTIAL_COMMANDS.filter((command) => availableCommandNames.includes(command.name));
}

export default function commandAvailabilityExtension(pi: ExtensionAPI) {
	let accessibleCommandsPromise: Promise<CommandInfo[]> | undefined;
	let accessibleCommands: CommandInfo[] | undefined;

	function refreshAccessibleCommands(ctx: ExtensionContext) {
		accessibleCommandsPromise = probeAccessibleCommands(pi, ctx)
			.then((commands) => {
				accessibleCommands = commands;
				return commands;
			})
			.catch((error) => {
				const message = error instanceof Error ? error.message : String(error);
				console.warn(`[command-availability] could not probe shell commands: ${message}`);
				accessibleCommands = [];
				return [];
			});

		return accessibleCommandsPromise;
	}

	pi.on("session_start", (_event, ctx) => {
		accessibleCommands = undefined;
		void refreshAccessibleCommands(ctx);
	});

	pi.on("before_agent_start", async (event, ctx) => {
		const commands = accessibleCommands ?? (await (accessibleCommandsPromise ?? refreshAccessibleCommands(ctx)));
		const note = formatAccessibleCommands(commands);
		if (!note) return;
		return {
			systemPrompt: `${event.systemPrompt}\n\n${note}`,
		};
	});
}
