import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import type { ExtensionAPI, ExtensionContext, McpServerConfig } from "@earendil-works/pi-coding-agent";
import { readRepoMcpConfig } from "./repo-mcp-config.ts";
import { saveRepoMcpApproval } from "./repo-mcp-approvals.ts";
import { registerRepoMcpLoader } from "./repo-mcp-loader.ts";

const fixtures: string[] = [];
afterEach(() => fixtures.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true })));

function createLoaderFixture(servers: Record<string, unknown> = { local: { command: "node", args: ["server.js"] } }) {
	const directory = mkdtempSync(join(tmpdir(), "repo-mcp-loader-"));
	fixtures.push(directory);
	const root = join(directory, "repo");
	const agentDir = join(directory, "agent");
	mkdirSync(join(root, ".git"), { recursive: true });
	mkdirSync(agentDir);
	const configPath = join(root, ".mcp.json");
	writeFileSync(configPath, JSON.stringify({ mcpServers: servers }));
	let handler: (event: { type: "session_start" }, ctx: ExtensionContext) => Promise<void>;
	const registered = new Map<string, McpServerConfig>();
	const unregistered: string[] = [];
	const external = new Set<string>();
	const prompts: string[] = [];
	const notifications: string[] = [];
	const controls = { choice: "Approve this session" as string | undefined, hasUI: true, selectEffect: () => {} };
	const pi = {
		on(event: string, callback: typeof handler) {
			assert.equal(event, "session_start");
			handler = callback;
		},
		registerMcpServer(name: string, config: McpServerConfig) {
			if (external.has(name)) throw new Error("name belongs to another extension");
			if (name === "invalid" || config === null || Array.isArray(config)) throw new Error("invalid server config");
			registered.set(name, config);
		},
		unregisterMcpServer(name: string) { unregistered.push(name); registered.delete(name); },
	} as unknown as ExtensionAPI;
	registerRepoMcpLoader(pi, agentDir);
	async function run() {
		const ctx = {
			cwd: root,
			hasUI: controls.hasUI,
			ui: {
				select: async (title: string) => { prompts.push(title); controls.selectEffect(); return controls.choice; },
				notify: (message: string) => notifications.push(message),
			},
		} as unknown as ExtensionContext;
		await handler({ type: "session_start" }, ctx);
	}
	return { root, agentDir, configPath, registered, unregistered, external, prompts, notifications, controls, run };
}

test("registers only at session start after session-only approval", async () => {
	const fixture = createLoaderFixture();
	assert.equal(fixture.registered.size, 0);
	await fixture.run();
	assert.equal(fixture.registered.get("local")!.cwd, realpathSync(fixture.root));
	assert.equal(existsSync(join(fixture.agentDir, "repo-mcp-approvals.json")), false);
	assert.match(fixture.notifications.join("\n"), /registered.*1.*\/mcp/i);
	assert.doesNotMatch(fixture.notifications.join("\n"), /connected/i);
});

for (const choice of [undefined, "Skip"]) {
	test(`skips cancelled or declined approval ${choice}`, async () => {
		const fixture = createLoaderFixture();
		fixture.controls.choice = choice;
		await fixture.run();
		assert.equal(fixture.registered.size, 0);
		assert.equal(existsSync(join(fixture.agentDir, "repo-mcp-approvals.json")), false);
	});
}

test("remembers approval and loads matching config without a UI", async () => {
	const fixture = createLoaderFixture();
	fixture.controls.choice = "Approve and remember";
	await fixture.run();
	assert.equal(fixture.registered.size, 1);
	fixture.controls.hasUI = false;
	await fixture.run();
	assert.equal(fixture.registered.size, 1);
	assert.equal(fixture.prompts.length, 1);
	assert.deepEqual(fixture.unregistered, ["local"]);
	const saved = readFileSync(join(fixture.agentDir, "repo-mcp-approvals.json"), "utf8");
	assert.doesNotMatch(saved, /server.js/);
});

test("requires approval again after a config change", async () => {
	const fixture = createLoaderFixture();
	fixture.controls.choice = "Approve and remember";
	await fixture.run();
	writeFileSync(fixture.configPath, '{"mcpServers":{"changed":{"command":"node"}}}');
	fixture.controls.choice = "Skip";
	await fixture.run();
	assert.equal(fixture.prompts.length, 2);
	assert.equal(fixture.registered.size, 0);
});

test("refuses unapproved config without a UI", async () => {
	const fixture = createLoaderFixture();
	fixture.controls.hasUI = false;
	await fixture.run();
	assert.equal(fixture.registered.size, 0);
	assert.equal(fixture.prompts.length, 0);
	assert.match(fixture.notifications.join("\n"), /approval/i);
});

test("fails closed on corrupt approval state", async () => {
	const fixture = createLoaderFixture();
	writeFileSync(join(fixture.agentDir, "repo-mcp-approvals.json"), "bad-state");
	await fixture.run();
	assert.equal(fixture.registered.size, 0);
	assert.equal(fixture.prompts.length, 0);
	assert.match(fixture.notifications.join("\n"), /Repo MCP approval/);
});

test("fails closed if saved approval cannot be written", async () => {
	const fixture = createLoaderFixture();
	fixture.controls.choice = "Approve and remember";
	fixture.controls.selectEffect = () => mkdirSync(join(fixture.agentDir, "repo-mcp-approvals.json"));
	await fixture.run();
	assert.equal(fixture.registered.size, 0);
	assert.match(fixture.notifications.join("\n"), /Repo MCP approval/);
});

test("missing config is silent and unregisters stale entries", async () => {
	const fixture = createLoaderFixture();
	await fixture.run();
	fixture.notifications.length = 0;
	rmSync(fixture.configPath);
	await fixture.run();
	assert.equal(fixture.registered.size, 0);
	assert.deepEqual(fixture.notifications, []);
});

test("malformed config unregisters stale entries without leaking content", async () => {
	const fixture = createLoaderFixture();
	await fixture.run();
	writeFileSync(fixture.configPath, '{"secret":"never-log-this",');
	await fixture.run();
	assert.equal(fixture.registered.size, 0);
	assert.match(fixture.notifications.join("\n"), /Repo MCP config/);
	assert.doesNotMatch(fixture.notifications.join("\n"), /never-log-this/);
});

test("skips conflicting and invalid entries while registering valid entries", async () => {
	const fixture = createLoaderFixture({ conflict: { command: "node" }, invalid: null, valid: { command: "node", enabled: false } });
	fixture.external.add("conflict");
	await fixture.run();
	assert.deepEqual([...fixture.registered.keys()], ["valid"]);
	assert.equal(fixture.registered.get("valid")!.enabled, false);
	assert.match(fixture.notifications.join("\n"), /conflict/);
	assert.match(fixture.notifications.join("\n"), /invalid/);
	await fixture.run();
	assert.ok(fixture.unregistered.every((name) => name === "valid"));
});

test("preserves HTTP, OAuth, headers, exposure, and environment settings", async () => {
	const remote = { type: "http", url: "https://example.com/mcp", headers: { Authorization: "Bearer ${TOKEN}" }, oauth: { clientId: "test", clientSecret: "${SECRET}" }, exposure: "deferred", toolExposure: { "read_*": "direct" }, timeout: 17 };
	const local = { command: "node", args: ["./server.js"], env: { TOKEN: "${TOKEN}" }, exposure: "codemode-deferred" };
	const fixture = createLoaderFixture({ remote, local });
	await fixture.run();
	assert.deepEqual(fixture.registered.get("remote"), remote);
	assert.deepEqual(fixture.registered.get("local"), { ...local, cwd: realpathSync(fixture.root) });
	assert.ok(fixture.prompts[0].includes(".mcp.json"));
	assert.ok(fixture.prompts[0].includes("remote"));
	assert.doesNotMatch(fixture.prompts[0], /Bearer|\$\{TOKEN\}|\$\{SECRET\}/);
});

for (const cwd of [undefined, "tools", "/absolute/path", "~/tools", "~"]) {
	test(`resolves stdio working directory ${cwd}`, async () => {
		const fixture = createLoaderFixture({ local: { command: "node", ...(cwd === undefined ? {} : { cwd }) } });
		await fixture.run();
		const expected = cwd === undefined ? realpathSync(fixture.root) : cwd === "tools" ? join(realpathSync(fixture.root), "tools") : cwd;
		assert.equal(fixture.registered.get("local")!.cwd, expected);
	});
}

test("registers only the snapshot shown for approval", async () => {
	const fixture = createLoaderFixture();
	fixture.controls.choice = "Approve and remember";
	fixture.controls.selectEffect = () => writeFileSync(fixture.configPath, '{"mcpServers":{"unseen":{"command":"unseen"}}}');
	await fixture.run();
	assert.deepEqual([...fixture.registered.keys()], ["local"]);
	fixture.controls.hasUI = false;
	await fixture.run();
	assert.equal(fixture.registered.size, 0);
});

test("loads a saved approval made in a previous process", async () => {
	const fixture = createLoaderFixture();
	await saveRepoMcpApproval(fixture.agentDir, readRepoMcpConfig(fixture.root)!);
	fixture.controls.hasUI = false;
	await fixture.run();
	assert.equal(fixture.registered.size, 1);
	assert.equal(fixture.prompts.length, 0);
});
