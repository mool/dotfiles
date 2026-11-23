# Repo MCP discovery

This global extension loads servers from the nearest Git repo's root `.mcp.json`. It also works when Pi starts in a subdirectory, worktree, or submodule. It loads one config, not a merge of ancestor configs. Non-Git folders are ignored.

## Activate

Run `/reload` or start a new Pi session in a repo. Pi discovers `index.ts` automatically. Review the detected `.mcp.json`, then choose:

- **Approve and remember** to save approval for this exact config.
- **Approve this session** to load it without saving approval.
- **Skip** to leave its servers unloaded.

Changed config contents require approval again. Headless runs load only configs with matching saved approval. Approval is separate from Pi's native project trust and does not sandbox commands or guarantee that referenced scripts have not changed.

Saved fingerprints live in `repo-mcp-approvals.json` under Pi's agent directory. Remove that file to reset all saved approvals, or remove a repo's key to reset only that repo. No config contents or secrets are stored there. Concurrent saves use an atomic rename and a short-lived lock directory. If a crashed writer leaves `repo-mcp-approvals.json.lock`, startup refuses to save new approvals. After confirming no writer is using it, remove that empty lock directory.

## Server behavior

The config must contain an `mcpServers` object and resolve to a regular file. Symlinks to regular files work; devices and FIFOs are rejected before reading, so an unapproved config cannot block startup by waiting on stdin. Pi validates each server and manages its connection, tools, and authentication. Invalid entries are reported while valid entries still load. Legacy SSE is unsupported by native Pi; use a streamable HTTP endpoint.

Stdio servers start from the repo root by default. Relative `cwd` values resolve from that root. Commands and arguments stay unchanged. Environment variables, headers, OAuth, exposure, disabled entries, and timeouts follow Pi's native MCP rules.

Existing native `~/.pi/agent/mcp.json` and trusted project `.pi/mcp.json` entries win when names conflict. Names another extension already registered are skipped rather than overwritten.

Open `/mcp` to inspect connection status, sign in, or reconnect. Its exposure and enabled changes for extension-registered servers apply only to the current session. Edit `.mcp.json` and run `/reload` to persist config changes. There is no file watcher.

`pi mcp list` and other shell MCP commands do not load extensions, so they do not show these servers.

## Tests

Unit tests run with Node's native TypeScript support:

```bash
node --test ~/.pi/agent/extensions/repo-mcp/repo-mcp-{config,approvals,loader}.test.ts
```

Include the real Pi loader and isolated local-MCP tests by specifying the installed Pi package directory:

```bash
PI_PACKAGE_DIR=/opt/homebrew/lib/node_modules/@earendil-works/pi-coding-agent \
  node --test ~/.pi/agent/extensions/repo-mcp/*.test.ts
```

Tests use temporary fixtures, no personal MCP servers, and no model requests. Removing this extension directory disables repo config discovery after `/reload`.
