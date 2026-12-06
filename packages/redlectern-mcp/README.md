# redlectern-mcp

Zero-dependency Node.js (`>=18`) stdio-to-Streamable-HTTP bridge for the public [RedLectern](https://redlectern.com) MCP server (`https://redlectern.com/mcp`).

Most modern MCP clients (Claude Code, Cursor, Windsurf, ChatGPT, and Claude Desktop Connectors) can connect directly to `https://redlectern.com/mcp` over Streamable HTTP with no local installation. Use `redlectern-mcp` when connecting a stdio-only MCP client.

## Requirements

- Node.js `>= 18.0.0` (uses built-in `fetch` and `node:readline`, with zero runtime dependencies).
- No API key, account, or environment configuration required.

## Usage

Run directly from a clone of `redlectern-public`:

```bash
node packages/redlectern-mcp/bin/cli.mjs
```

Or install globally from the local package directory:

```bash
npm install -g ./packages/redlectern-mcp
redlectern-mcp --version
```

### CLI Options & Environment Variables

```text
redlectern-mcp [--url <endpoint>] [--timeout <ms>]

Options:
  --url <url>       MCP Streamable HTTP endpoint (default: https://redlectern.com/mcp)
  --timeout <ms>    Per-request timeout in milliseconds (default: 30000)
  -v, --version     Print version and exit
  -h, --help        Show help message

Environment variables:
  REDLECTERN_MCP_URL         Overrides the default endpoint URL
  REDLECTERN_MCP_TIMEOUT_MS  Overrides the default request timeout in ms
```

## Example Stdio Client Configuration

```json
{
  "mcpServers": {
    "redlectern": {
      "command": "redlectern-mcp"
    }
  }
}
```

## Local Smoke Test

Pipe an MCP `initialize` + `tools/list` + `tools/call` session into the bridge:

```bash
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"smoke-test","version":"1.0.0"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_books","arguments":{"query":"frankenstein","limit":1}}}' \
  | node packages/redlectern-mcp/bin/cli.mjs
```

## License

[MIT](LICENSE)
