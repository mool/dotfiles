import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, openSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

/** A repo MCP config snapshot; approval and registration must use this same content. */
export interface RepoMcpConfig {
	repoRoot: string;
	configPath: string;
	fingerprint: string;
	servers: Record<string, unknown>;
}

function isMissingFile(error: unknown): boolean {
	return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isMcpRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Read only the nearest Git repo's root MCP config, including from worktree subdirectories. */
export function readRepoMcpConfig(cwd: string): RepoMcpConfig | undefined {
	let repoRoot: string;
	try {
		repoRoot = realpathSync(cwd);
	} catch {
		throw new Error(`Repo MCP config: cannot resolve session directory ${cwd}`);
	}

	while (true) {
		try {
			const marker = statSync(join(repoRoot, ".git"));
			if (marker.isFile() || marker.isDirectory()) break;
		} catch (error) {
			if (!isMissingFile(error)) throw new Error(`Repo MCP config: cannot inspect Git root at ${repoRoot}`);
		}
		const parent = dirname(repoRoot);
		if (parent === repoRoot) return undefined;
		repoRoot = parent;
	}

	const configPath = join(repoRoot, ".mcp.json");
	let contents: Buffer;
	let descriptor: number | undefined;
	try {
		// Nonblocking open avoids FIFO hangs; inspecting this descriptor also avoids a stat/open race.
		descriptor = openSync(configPath, constants.O_RDONLY | constants.O_NONBLOCK);
		if (!fstatSync(descriptor).isFile()) {
			throw new Error(`Repo MCP config: expected a regular file at ${configPath}`);
		}
		contents = readFileSync(descriptor);
	} catch (error) {
		if (isMissingFile(error)) return undefined;
		if (error instanceof Error && error.message.startsWith("Repo MCP config:")) throw error;
		throw new Error(`Repo MCP config: cannot read ${configPath}`);
	} finally {
		if (descriptor !== undefined) closeSync(descriptor);
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(contents.toString("utf8").replace(/^\uFEFF/, ""));
	} catch {
		throw new Error(`Repo MCP config: invalid JSON in ${configPath}`);
	}
	if (!isMcpRecord(parsed) || !isMcpRecord(parsed.mcpServers)) {
		throw new Error(`Repo MCP config: expected a top-level mcpServers object in ${configPath}`);
	}
	return {
		repoRoot,
		configPath,
		fingerprint: createHash("sha256").update(contents).digest("hex"),
		servers: parsed.mcpServers,
	};
}
