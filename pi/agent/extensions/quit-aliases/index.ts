import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const EXIT_COMMANDS = ["exit", "q", "bye"] as const;

export default function quitAliasesExtension(pi: ExtensionAPI) {
	for (const name of EXIT_COMMANDS) {
		pi.registerCommand(name, {
			description: "Quit Pi",
			handler: async (_args, ctx) => {
				ctx.shutdown();
			},
		});
	}
}
