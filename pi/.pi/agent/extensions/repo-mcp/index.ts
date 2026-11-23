import { getAgentDir, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerRepoMcpLoader } from "./repo-mcp-loader.ts";

/** Load approved repo-root .mcp.json servers through Pi's native MCP support. */
export default function repoMcpExtension(pi: ExtensionAPI): void {
	registerRepoMcpLoader(pi, getAgentDir());
}
