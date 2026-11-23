import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setTimeout } from "node:timers/promises";
import { afterEach, test } from "node:test";
import { saveRepoMcpApproval } from "./repo-mcp-approvals.ts";
import { readRepoMcpConfig } from "./repo-mcp-config.ts";
import { registerRepoMcpLoader } from "./repo-mcp-loader.ts";

const packageDir = process.env.PI_PACKAGE_DIR;
const extensionDir = dirname(fileURLToPath(import.meta.url));
const fixtures: string[] = [];
afterEach(() => fixtures.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true })));
function integrationDirectory() {
	const path = mkdtempSync(join(tmpdir(), "repo-mcp-integration-"));
	fixtures.push(path);
	return path;
}

async function installedPi() {
	return import(pathToFileURL(join(packageDir!, "dist", "index.js")).href);
}

async function waitUntil(check: () => boolean, description: string, timeout = 10000) {
	const deadline = Date.now() + timeout;
	while (!check()) {
		if (Date.now() > deadline) throw new Error(`Timed out waiting for ${description}`);
		await setTimeout(20);
	}
}

test("Pi's real extension loader discovers exactly one global entry point", { skip: !packageDir }, async () => {
	const pi = await installedPi();
	const root = integrationDirectory();
	const agentDir = join(root, "agent");
	mkdirSync(join(agentDir, "extensions"), { recursive: true });
	symlinkSync(extensionDir, join(agentDir, "extensions", "repo-mcp"));
	const loaded = await pi.discoverAndLoadExtensions([], root, agentDir);
	assert.deepEqual(loaded.errors, []);
	assert.equal(loaded.extensions.length, 1);
	assert.equal(loaded.extensions[0].path, join(agentDir, "extensions", "repo-mcp", "index.ts"));
	assert.equal(loaded.extensions[0].handlers.get("session_start").length, 1);
	assert.equal(loaded.runtime.mcpServers.list().length, 0);
});

const fakeMcpServer = `
import { createInterface } from 'node:readline';
import { writeFileSync } from 'node:fs';
const label = process.argv[2];
writeFileSync(process.argv[3], JSON.stringify({ pid: process.pid, cwd: process.cwd() }));
const input = createInterface({ input: process.stdin });
input.on('line', line => {
  const request = JSON.parse(line);
  if (request.id === undefined) return;
  let result;
  if (request.method === 'initialize') result = { protocolVersion: request.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'repo-mcp-test', version: '1' } };
  else if (request.method === 'tools/list') result = { tools: [{ name: label, description: 'Local fixture tool', inputSchema: { type: 'object', properties: {} } }] };
  else if (request.method === 'tools/call') result = { content: [{ type: 'text', text: process.cwd() }] };
  else if (request.method === 'ping') result = {};
  else { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, error: { code: -32601, message: 'Method not found' } }) + '\\n'); return; }
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) + '\\n');
});
input.on('close', () => process.exit(0));
`;

for (const nativeOverride of [false, true]) {
	test(`native Pi MCP connects approved repo config, override=${nativeOverride}`, { skip: !packageDir, timeout: 20000 }, async () => {
		const pi = await installedPi();
		const directory = integrationDirectory();
		const root = join(directory, "repo");
		const agentDir = join(directory, "agent");
		const subdir = join(root, "nested");
		mkdirSync(join(root, ".git"), { recursive: true });
		mkdirSync(agentDir);
		mkdirSync(subdir);
		const serverPath = join(root, "fixture-server.mjs");
		const repoStartedPath = join(root, "repo-started.json");
		const nativeStartedPath = join(root, "native-started.json");
		writeFileSync(serverPath, fakeMcpServer);
		const repoEntry = { command: process.execPath, args: [serverPath, "repo_tool", repoStartedPath], exposure: "direct" };
		writeFileSync(join(root, ".mcp.json"), JSON.stringify({ mcpServers: { fixture: repoEntry, invalid: null } }));
		await saveRepoMcpApproval(agentDir, readRepoMcpConfig(root)!);
		const settingsManager = pi.SettingsManager.inMemory({ packages: [], defaultProjectTrust: "never" });
		const nativeEntry = { command: process.execPath, args: [serverPath, "native_tool", nativeStartedPath], cwd: root, exposure: "direct" };
		const loader = new pi.DefaultResourceLoader({
			cwd: subdir, agentDir, settingsManager,
			noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
			extensionFactories: [
				pi.createMcpExtension({
					loadConfig: () => ({ servers: nativeOverride ? [{ name: "fixture", config: nativeEntry, source: join(agentDir, "mcp.json"), scope: "global" }] : [], errors: [] }),
					logPath: join(agentDir, "mcp.log"),
				}),
				(api: Parameters<typeof registerRepoMcpLoader>[0]) => registerRepoMcpLoader(api, agentDir),
			],
		});
		await loader.reload();
		assert.deepEqual(loader.getExtensions().errors, []);
		const modelRuntime = await pi.ModelRuntime.create({ authPath: join(agentDir, "auth.json"), modelsPath: null, modelsStorePath: join(agentDir, "models-store.json"), refreshOnCreate: false, allowModelNetwork: false });
		const { session } = await pi.createAgentSession({ cwd: subdir, agentDir, modelRuntime, resourceLoader: loader, settingsManager, noTools: "builtin", sessionManager: pi.SessionManager.inMemory(subdir) });
		const errors: unknown[] = [];
		let childPid: number | undefined;
		try {
			await session.bindExtensions({ onError: (error: unknown) => errors.push(error) });
			const toolName = `mcp__fixture__${nativeOverride ? "native_tool" : "repo_tool"}`;
			await waitUntil(() => session.getActiveToolNames().includes(toolName), toolName);
			assert.deepEqual(errors, []);
			const startedPath = nativeOverride ? nativeStartedPath : repoStartedPath;
			const started = JSON.parse(readFileSync(startedPath, "utf8"));
			childPid = started.pid;
			assert.equal(started.cwd, realpathSync(root));
			if (nativeOverride) assert.equal(existsSync(repoStartedPath), false);
			assert.ok(!session.getActiveToolNames().includes("mcp__invalid__repo_tool"));
		} finally {
			await session.extensionRunner.emit({ type: "session_shutdown" });
			session.dispose();
		}
		assert.ok(childPid);
		await waitUntil(() => {
			try { process.kill(childPid!, 0); return false; } catch { return true; }
		}, "fixture process shutdown", 3000);
	});
}
