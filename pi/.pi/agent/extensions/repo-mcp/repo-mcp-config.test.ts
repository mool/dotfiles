import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { readRepoMcpConfig } from "./repo-mcp-config.ts";

const fixtures: string[] = [];
afterEach(() => fixtures.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true })));

function createRepoFixture(worktree = false) {
	const path = mkdtempSync(join(tmpdir(), "repo-mcp-config-"));
	fixtures.push(path);
	if (worktree) writeFileSync(join(path, ".git"), "gitdir: /unused/worktree\n");
	else mkdirSync(join(path, ".git"));
	writeFileSync(join(path, ".mcp.json"), JSON.stringify({ mcpServers: { local: { command: "node", args: ["server.js"] } } }));
	return path;
}

test("reads the repo-root MCP config from a subdirectory", () => {
	const root = createRepoFixture();
	const subdir = join(root, "src", "nested");
	mkdirSync(subdir, { recursive: true });
	const config = readRepoMcpConfig(subdir)!;
	assert.equal(config.repoRoot, realpathSync(root));
	assert.equal(config.configPath, join(config.repoRoot, ".mcp.json"));
	assert.deepEqual(config.servers, { local: { command: "node", args: ["server.js"] } });
	assert.deepEqual(readRepoMcpConfig(root), config);
	assert.match(config.fingerprint, /^[a-f0-9]{64}$/);
});

test("recognizes worktree .git files", () => {
	assert.ok(readRepoMcpConfig(createRepoFixture(true)));
});

test("stops at the nearest nested Git root", () => {
	const parent = createRepoFixture();
	const child = join(parent, "child");
	mkdirSync(join(child, ".git"), { recursive: true });
	assert.equal(readRepoMcpConfig(child), undefined);
	writeFileSync(join(child, ".mcp.json"), '{"mcpServers":{"child":{"url":"https://example.com/mcp"}}}');
	assert.deepEqual(Object.keys(readRepoMcpConfig(child)!.servers), ["child"]);
});

test("canonicalizes symlinked session directories", () => {
	const root = createRepoFixture();
	const alias = join(root, "alias");
	symlinkSync(root, alias);
	assert.deepEqual(readRepoMcpConfig(alias), readRepoMcpConfig(root));
});

test("ignores non-repo folders and missing root config", () => {
	const root = createRepoFixture();
	rmSync(join(root, ".git"), { recursive: true });
	assert.equal(readRepoMcpConfig(root), undefined);
	mkdirSync(join(root, ".git"));
	rmSync(join(root, ".mcp.json"));
	assert.equal(readRepoMcpConfig(root), undefined);
});

test("rejects malformed JSON without echoing its contents", () => {
	const root = createRepoFixture();
	writeFileSync(join(root, ".mcp.json"), '{"secret":"do-not-print-this",');
	assert.throws(() => readRepoMcpConfig(root), (error: Error) => {
		assert.match(error.message, /^Repo MCP config/);
		assert.doesNotMatch(error.message, /do-not-print-this/);
		return true;
	});
});

for (const value of [null, [], {}, { mcpServers: null }, { mcpServers: [] }, { mcpServers: "invalid" }]) {
	test(`rejects config shape ${JSON.stringify(value)}`, () => {
		const root = createRepoFixture();
		writeFileSync(join(root, ".mcp.json"), JSON.stringify(value));
		assert.throws(() => readRepoMcpConfig(root), /^Error: Repo MCP config/);
	});
}

test("accepts a UTF-8 BOM and fingerprints the captured contents", () => {
	const root = createRepoFixture();
	const path = join(root, ".mcp.json");
	const before = readRepoMcpConfig(root)!;
	writeFileSync(path, `\uFEFF${readFileSync(path, "utf8")}\n`);
	const after = readRepoMcpConfig(root)!;
	assert.deepEqual(after.servers, before.servers);
	assert.notEqual(after.fingerprint, before.fingerprint);
});

test("accepts a config symlink whose target is a regular file", () => {
	const root = createRepoFixture();
	const path = join(root, ".mcp.json");
	const original = readRepoMcpConfig(root)!;
	writeFileSync(join(root, "shared-mcp.json"), readFileSync(path));
	rmSync(path);
	symlinkSync("shared-mcp.json", path);
	assert.deepEqual(readRepoMcpConfig(root), original);
});

for (const target of ["stdin symlink", "FIFO"]) {
	test(`rejects ${target} before a synchronous read can hang startup`, { skip: process.platform === "win32", timeout: 5000 }, async () => {
		const root = createRepoFixture();
		const path = join(root, ".mcp.json");
		rmSync(path);
		if (target === "stdin symlink") symlinkSync("/dev/stdin", path);
		else execFileSync("mkfifo", [path]);
		const moduleUrl = new URL("./repo-mcp-config.ts", import.meta.url).href;
		const source = `import { readRepoMcpConfig } from ${JSON.stringify(moduleUrl)}; console.log("READY"); try { readRepoMcpConfig(${JSON.stringify(root)}); console.log("RETURNED"); } catch (error) { console.log("REJECTED", error.message); }`;
		const child = spawn(process.execPath, ["--input-type=module", "-e", source], { stdio: ["pipe", "pipe", "pipe"] });
		let stdout = "", stderr = "", timedOut = false;
		let readTimer: ReturnType<typeof setTimeout> | undefined;
		const failSafe = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, 2000);
		child.stdout.on("data", (data) => {
			stdout += data.toString();
			if (!readTimer && stdout.includes("READY")) readTimer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, 500);
		});
		child.stderr.on("data", (data) => { stderr += data.toString(); });
		try {
			const code = await new Promise<number | null>((resolve, reject) => {
				child.on("error", reject);
				child.on("close", resolve);
			});
			assert.equal(timedOut, false, `config read blocked until SIGKILL; stdout=${stdout}, stderr=${stderr}`);
			assert.equal(code, 0, stderr);
			assert.match(stdout, /REJECTED Repo MCP config: expected a regular file/);
			assert.doesNotMatch(stdout, /RETURNED/);
		} finally {
			clearTimeout(failSafe);
			clearTimeout(readTimer);
			child.kill("SIGKILL");
			child.stdin.destroy();
		}
	});
}
