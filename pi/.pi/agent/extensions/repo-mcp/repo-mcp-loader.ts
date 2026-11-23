import { isAbsolute, resolve } from "node:path";
import type { ExtensionAPI, McpServerConfig } from "@earendil-works/pi-coding-agent";
import { isRepoMcpApproved, saveRepoMcpApproval } from "./repo-mcp-approvals.ts";
import { readRepoMcpConfig } from "./repo-mcp-config.ts";

function resolveRepoMcpServerCwd(value: unknown, repoRoot: string): McpServerConfig {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return value as McpServerConfig;
	const entry = value as Record<string, unknown>;
	if (typeof entry.command !== "string" || typeof entry.url === "string") return entry as unknown as McpServerConfig;
	const cwd = entry.cwd;
	if (cwd === undefined) return { ...entry, cwd: repoRoot } as McpServerConfig;
	if (typeof cwd === "string" && !isAbsolute(cwd) && cwd !== "~" && !cwd.startsWith("~/") && !cwd.startsWith("~\\")) {
		return { ...entry, cwd: resolve(repoRoot, cwd) } as McpServerConfig;
	}
	return entry as unknown as McpServerConfig;
}

/** Register repo-root MCP servers on session startup only after approving the captured config. */
export function registerRepoMcpLoader(pi: ExtensionAPI, agentDir: string): void {
	const ownedServers = new Set<string>();

	pi.on("session_start", async (_event, ctx) => {
		for (const name of ownedServers) pi.unregisterMcpServer(name);
		ownedServers.clear();

		try {
			const config = readRepoMcpConfig(ctx.cwd);
			if (!config || Object.keys(config.servers).length === 0) return;

			if (!isRepoMcpApproved(agentDir, config)) {
				if (!ctx.hasUI) {
					ctx.ui.notify(`Repo MCP loader: skipped ${config.configPath}; config approval is required in an interactive session.`, "warning");
					return;
				}
				const choice = await ctx.ui.select(
					`Allow repo MCP servers?\n${config.configPath}\nServers: ${Object.keys(config.servers).join(", ")}\n\nReview this file before approving. MCP startup can execute commands and contact remote services. Changed configs require approval again.`,
					["Approve and remember", "Approve this session", "Skip"],
				);
				if (choice === "Approve and remember") await saveRepoMcpApproval(agentDir, config);
				else if (choice !== "Approve this session") return;
			}

			for (const [name, entry] of Object.entries(config.servers)) {
				try {
					pi.registerMcpServer(name, resolveRepoMcpServerCwd(entry, config.repoRoot));
					ownedServers.add(name);
				} catch (error) {
					const message = error instanceof Error ? error.message : "registration failed";
					ctx.ui.notify(`Repo MCP loader: skipped server ${JSON.stringify(name)}: ${message}`, "warning");
				}
			}
			ctx.ui.notify(`Repo MCP loader: registered ${ownedServers.size} server(s) from ${config.configPath}. Check /mcp for connection status.`, "info");
		} catch (error) {
			const message = error instanceof Error ? error.message : "config loading failed";
			ctx.ui.notify(`Repo MCP loader: ${message}`, "warning");
		}
	});
}
