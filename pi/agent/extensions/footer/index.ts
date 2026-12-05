import type { AssistantMessage } from "@earendil-works/pi-ai";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import {
	createPoePointBalanceTracker,
	formatPoePointBalance,
} from "./poe-balance";

function formatCwd(cwd: string): string {
	const home = (globalThis as { process?: { env?: { HOME?: string } } }).process
		?.env?.HOME;
	if (home && cwd.startsWith(home)) {
		return `~${cwd.slice(home.length)}`;
	}
	return cwd;
}

function formatContext(ctx: ExtensionContext): string | undefined {
	const usage = ctx.getContextUsage();
	const contextWindow = usage?.contextWindow ?? ctx.model?.contextWindow;
	if (!contextWindow || !usage || usage.percent === null) {
		return undefined;
	}
	return `${Math.round(usage.percent)}%/${(contextWindow / 1000).toFixed(0)}k`;
}

function getSessionCost(ctx: ExtensionContext): number | undefined {
	let cost = 0;
	for (const entry of ctx.sessionManager.getBranch()) {
		if (entry.type === "message" && entry.message.role === "assistant") {
			cost += (entry.message as AssistantMessage).usage.cost.total;
		}
	}
	return cost > 0 ? cost : undefined;
}

function formatCost(cost: number | undefined): string | undefined {
	if (cost == null || cost <= 0) return undefined;
	return `$${cost.toFixed(4)}`;
}

function formatThinking(level: string): string {
	return level === "off" ? "off" : level;
}

export default function(pi: ExtensionAPI) {
	pi.on("session_start", (_event, ctx) => {
		ctx.ui.setFooter((tui, theme, footerData) => {
			const unsub = footerData.onBranchChange(() => tui.requestRender());
			const poeBalance = createPoePointBalanceTracker(ctx, () =>
				tui.requestRender(),
			);
			const requestPoeBalanceRefresh = () => {
				if (ctx.model?.provider === "poe") {
					poeBalance.requestRefresh();
				}
			};
			const unsubTurnEnd = pi.on("turn_end", () => {
				requestPoeBalanceRefresh();
			});
			const unsubAgentSettled = pi.on("agent_settled", () => {
				requestPoeBalanceRefresh();
			});

			return {
				dispose() {
					unsub();
					unsubTurnEnd();
					unsubAgentSettled();
					poeBalance.dispose();
				},
				invalidate() { },
				render(width: number): string[] {
					const model = ctx.model
						? `${ctx.model.provider}/${ctx.model.id}`
						: "no model";
					const isPoeModel = ctx.model?.provider === "poe";
					poeBalance.setEnabled(isPoeModel);
					const thinking = formatThinking(pi.getThinkingLevel());
					const context = formatContext(ctx);
					const balance = isPoeModel ? poeBalance.getBalance() : undefined;
					const cost = formatCost(getSessionCost(ctx));
					const cwd = formatCwd(ctx.cwd);
					const branch = footerData.getGitBranch();

					const left = [
						theme.fg("accent", model),
						theme.fg("dim", ` ${thinking}`),
						context ? theme.fg("muted", ` ${context}`) : "",
						cost ? theme.fg("warning", ` ${cost}`) : "",
						balance == null
							? ""
							: theme.fg("muted", ` ${formatPoePointBalance(balance)}`),
					].join("");
					const right = [
						theme.fg("muted", cwd),
						branch ? theme.fg("success", ` ${branch}`) : "",
					].join("");

					const gap = " ".repeat(
						Math.max(1, width - visibleWidth(left) - visibleWidth(right)),
					);
					return [truncateToWidth(left + gap + right, width)];
				},
			};
		});
	});
}
