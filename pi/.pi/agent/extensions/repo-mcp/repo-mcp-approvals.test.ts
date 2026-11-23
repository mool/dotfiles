import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import type { RepoMcpConfig } from "./repo-mcp-config.ts";
import { isRepoMcpApproved, saveRepoMcpApproval } from "./repo-mcp-approvals.ts";

const fixtures: string[] = [];
afterEach(() => fixtures.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true })));
function createApprovalFixture() {
	const agentDir = mkdtempSync(join(tmpdir(), "repo-mcp-approvals-"));
	fixtures.push(agentDir);
	return { agentDir, path: join(agentDir, "repo-mcp-approvals.json") };
}
function approvalConfig(repoRoot = "/repo/one", fingerprint = "a".repeat(64)): RepoMcpConfig {
	return { repoRoot, fingerprint, configPath: join(repoRoot, ".mcp.json"), servers: { secret: { command: "node", env: { TOKEN: "never-persist-this" } } } };
}

test("requires a saved matching config fingerprint", async () => {
	const { agentDir, path } = createApprovalFixture();
	const config = approvalConfig();
	assert.equal(isRepoMcpApproved(agentDir, config), false);
	await saveRepoMcpApproval(agentDir, config);
	assert.equal(isRepoMcpApproved(agentDir, config), true);
	assert.equal(isRepoMcpApproved(agentDir, approvalConfig("/repo/one", "b".repeat(64))), false);
	assert.equal(isRepoMcpApproved(agentDir, approvalConfig("/repo/two")), false);
	assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { "/repo/one": "a".repeat(64) });
	assert.doesNotMatch(readFileSync(path, "utf8"), /never-persist-this/);
	assert.equal(statSync(path).mode & 0o777, 0o600);
	assert.deepEqual(readdirSync(agentDir), ["repo-mcp-approvals.json"]);
});

for (const contents of ["broken-json", "null", "[]", '{"/repo/one":true}', '{"/repo/one":"invalid"}']) {
	test(`fails closed on invalid approval state ${contents}`, async () => {
		const { agentDir, path } = createApprovalFixture();
		writeFileSync(path, contents);
		assert.throws(() => isRepoMcpApproved(agentDir, approvalConfig()), /^Error: Repo MCP approval/);
		await assert.rejects(saveRepoMcpApproval(agentDir, approvalConfig()), /^Error: Repo MCP approval/);
		assert.equal(readFileSync(path, "utf8"), contents);
		assert.equal(existsSync(`${path}.lock`), false);
	});
}

test("preserves other approvals during concurrent saves", async () => {
	const { agentDir, path } = createApprovalFixture();
	await Promise.all(Array.from({ length: 12 }, (_, i) => saveRepoMcpApproval(agentDir, approvalConfig(`/repo/${i}`))));
	const approvals = JSON.parse(readFileSync(path, "utf8"));
	assert.equal(Object.keys(approvals).length, 12);
	for (let i = 0; i < 12; i++) assert.equal(approvals[`/repo/${i}`], "a".repeat(64));
	assert.equal(existsSync(`${path}.lock`), false);
});

test("times out safely on a pre-existing lock", async () => {
	const { agentDir, path } = createApprovalFixture();
	mkdirSync(`${path}.lock`);
	const started = Date.now();
	await assert.rejects(saveRepoMcpApproval(agentDir, approvalConfig()), /^Error: Repo MCP approval/);
	assert.ok(Date.now() - started < 5000);
	assert.equal(existsSync(`${path}.lock`), true);
	assert.equal(existsSync(path), false);
});

test("fails closed when the approval path is inaccessible as a file", async () => {
	const { agentDir, path } = createApprovalFixture();
	mkdirSync(path);
	assert.throws(() => isRepoMcpApproved(agentDir, approvalConfig()), /^Error: Repo MCP approval/);
	await assert.rejects(saveRepoMcpApproval(agentDir, approvalConfig()), /^Error: Repo MCP approval/);
});
