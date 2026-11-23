import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import type { RepoMcpConfig } from "./repo-mcp-config.ts";

function readRepoMcpApprovals(path: string): Record<string, string> {
	let contents: string;
	try {
		contents = readFileSync(path, "utf8");
	} catch (error) {
		if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") return {};
		throw new Error(`Repo MCP approval: cannot read ${path}`);
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(contents);
	} catch {
		throw new Error(`Repo MCP approval: invalid JSON in ${path}`);
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed) ||
		!Object.values(parsed).every((value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value))) {
		throw new Error(`Repo MCP approval: invalid fingerprints in ${path}`);
	}
	return parsed as Record<string, string>;
}

/** Saved repo MCP approval applies only to this canonical root and exact config fingerprint. */
export function isRepoMcpApproved(agentDir: string, config: RepoMcpConfig): boolean {
	return readRepoMcpApprovals(join(agentDir, "repo-mcp-approvals.json"))[config.repoRoot] === config.fingerprint;
}

async function acquireRepoMcpApprovalLock(lockPath: string): Promise<void> {
	for (let attempt = 0; attempt < 50; attempt++) {
		try {
			mkdirSync(lockPath);
			return;
		} catch (error) {
			if (typeof error !== "object" || error === null || !("code" in error) || error.code !== "EEXIST") throw error;
		}
		if (attempt < 49) await setTimeout(20);
	}
	throw new Error(`Repo MCP approval: timed out waiting for ${lockPath}`);
}

/** Save a config fingerprint atomically, preserving approvals written by other Pi sessions. */
export async function saveRepoMcpApproval(agentDir: string, config: RepoMcpConfig): Promise<void> {
	const path = join(agentDir, "repo-mcp-approvals.json");
	const lockPath = `${path}.lock`;
	const tempPath = `${path}.${process.pid}.${randomUUID()}.tmp`;
	try {
		mkdirSync(agentDir, { recursive: true });
		await acquireRepoMcpApprovalLock(lockPath);
		try {
			const approvals = readRepoMcpApprovals(path);
			approvals[config.repoRoot] = config.fingerprint;
			writeFileSync(tempPath, `${JSON.stringify(approvals, null, 2)}\n`, { mode: 0o600, flag: "wx" });
			renameSync(tempPath, path);
		} finally {
			try {
				rmSync(tempPath, { force: true });
			} finally {
				rmdirSync(lockPath);
			}
		}
	} catch (error) {
		if (error instanceof Error && error.message.startsWith("Repo MCP approval:")) throw error;
		throw new Error(`Repo MCP approval: cannot save ${path}`);
	}
}
