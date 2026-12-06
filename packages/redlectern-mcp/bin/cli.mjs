#!/usr/bin/env node

import process from "node:process";
import readline from "node:readline";

const VERSION = "1.0.0";
const DEFAULT_URL = "https://redlectern.com/mcp";
const DEFAULT_TIMEOUT_MS = 30000;

function printHelp() {
  process.stderr.write(
    [
      `redlectern-mcp v${VERSION}`,
      "",
      "Zero-dependency stdio-to-Streamable-HTTP MCP bridge for RedLectern.",
      "",
      "Usage:",
      "  redlectern-mcp [--url <endpoint>] [--timeout <ms>]",
      "",
      "Options:",
      `  --url <url>       MCP Streamable HTTP endpoint (default: ${DEFAULT_URL})`,
      `  --timeout <ms>    Per-request timeout in milliseconds (default: ${DEFAULT_TIMEOUT_MS})`,
      "  -v, --version     Print version and exit",
      "  -h, --help        Show this help message",
      "",
      "Environment variables:",
      "  REDLECTERN_MCP_URL         Overrides the default endpoint URL",
      "  REDLECTERN_MCP_TIMEOUT_MS  Overrides the default request timeout in ms",
      "",
    ].join("\n"),
  );
}

function parseArgs(argv) {
  let url = process.env.REDLECTERN_MCP_URL || DEFAULT_URL;
  let timeoutMs = Number(process.env.REDLECTERN_MCP_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      printHelp();
      process.exit(0);
    }
    if (arg === "-v" || arg === "--version") {
      process.stdout.write(`${VERSION}\n`);
      process.exit(0);
    }
    if (arg === "--url" && i + 1 < argv.length) {
      url = argv[++i];
      continue;
    }
    if (arg.startsWith("--url=")) {
      url = arg.slice("--url=".length);
      continue;
    }
    if (arg === "--timeout" && i + 1 < argv.length) {
      timeoutMs = Number(argv[++i]);
      continue;
    }
    if (arg.startsWith("--timeout=")) {
      timeoutMs = Number(arg.slice("--timeout=".length));
      continue;
    }
    process.stderr.write(`redlectern-mcp: unknown argument "${arg}"\n`);
    process.exit(2);
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    process.stderr.write(`redlectern-mcp: invalid --url "${url}"\n`);
    process.exit(2);
  }
  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    process.stderr.write(`redlectern-mcp: unsupported protocol "${parsedUrl.protocol}"\n`);
    process.exit(2);
  }

  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000) {
    process.stderr.write(`redlectern-mcp: invalid --timeout "${timeoutMs}" (must be >= 1000)\n`);
    process.exit(2);
  }

  return { endpointUrl: parsedUrl.toString(), timeoutMs };
}

function writeStdout(message) {
  if (process.stdout.destroyed || process.stdout.writableEnded) {
    return;
  }
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function makeJsonRpcError(id, code, message, data) {
  const err = { code, message };
  if (data !== undefined) {
    err.data = data;
  }
  return { jsonrpc: "2.0", id: id ?? null, error: err };
}

function hasRequestId(payload) {
  if (Array.isArray(payload)) {
    return payload.some((item) => item && typeof item === "object" && Object.hasOwn(item, "id") && item.id !== undefined);
  }
  return Boolean(payload && typeof payload === "object" && Object.hasOwn(payload, "id") && payload.id !== undefined);
}

function getErrorId(payload) {
  if (payload && typeof payload === "object" && !Array.isArray(payload) && Object.hasOwn(payload, "id")) {
    return payload.id;
  }
  return null;
}

const { endpointUrl, timeoutMs } = parseArgs(process.argv.slice(2));

let sessionId = null;
let protocolVersion = null;
let initPromise = null;
const inFlight = new Set();

function recordNegotiatedVersion(responsePayload, isInitialize) {
  if (
    isInitialize &&
    responsePayload &&
    typeof responsePayload === "object" &&
    responsePayload.result &&
    typeof responsePayload.result.protocolVersion === "string"
  ) {
    protocolVersion = responsePayload.result.protocolVersion;
  }
}

async function consumeSseStream(body, isInitialize) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const flushEvent = (rawEvent) => {
    const dataLines = [];
    for (const line of rawEvent.split(/\r?\n/)) {
      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).replace(/^ /, ""));
      }
    }
    const data = dataLines.join("\n").trim();
    if (!data || data === "[DONE]") {
      return;
    }
    try {
      const parsed = JSON.parse(data);
      recordNegotiatedVersion(parsed, isInitialize);
      writeStdout(parsed);
    } catch {
      process.stderr.write("redlectern-mcp: ignoring non-JSON SSE event\n");
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    let splitIdx = buffer.search(/\r?\n\r?\n/);
    while (splitIdx !== -1) {
      const rawEvent = buffer.slice(0, splitIdx);
      const match = buffer.slice(splitIdx).match(/^\r?\n\r?\n/);
      buffer = buffer.slice(splitIdx + (match ? match[0].length : 2));
      if (rawEvent.trim()) {
        flushEvent(rawEvent);
      }
      splitIdx = buffer.search(/\r?\n\r?\n/);
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    flushEvent(buffer);
  }
}

async function forwardMessage(payload) {
  const isInitialize = Boolean(
    payload && typeof payload === "object" && !Array.isArray(payload) && payload.method === "initialize",
  );

  if (!isInitialize && initPromise) {
    try {
      await initPromise;
    } catch {
      // Allow subsequent calls to still attempt forwarding.
    }
  }

  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "User-Agent": `redlectern-mcp/${VERSION}`,
  };
  if (sessionId) {
    headers["Mcp-Session-Id"] = sessionId;
  }
  if (protocolVersion) {
    headers["MCP-Protocol-Version"] = protocolVersion;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpointUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const nextSessionId = response.headers.get("mcp-session-id");
    if (nextSessionId) {
      sessionId = nextSessionId;
    }

    if (response.status === 202 || response.status === 204) {
      return;
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();

    if (!response.ok) {
      const errorBody = (await response.text()).slice(0, 4096).trim();
      if (errorBody) {
        try {
          const parsedError = JSON.parse(errorBody);
          if (parsedError && typeof parsedError === "object" && parsedError.jsonrpc === "2.0") {
            writeStdout(parsedError);
            return;
          }
        } catch {
          // Fall through to structured transport error below.
        }
      }
      if (hasRequestId(payload)) {
        writeStdout(
          makeJsonRpcError(
            getErrorId(payload),
            -32000,
            `Upstream HTTP ${response.status} ${response.statusText}`.trim(),
            errorBody || undefined,
          ),
        );
      } else {
        process.stderr.write(`redlectern-mcp: upstream HTTP ${response.status}\n`);
      }
      return;
    }

    if (contentType.includes("text/event-stream") && response.body) {
      await consumeSseStream(response.body, isInitialize);
      return;
    }

    const text = (await response.text()).trim();
    if (!text) {
      return;
    }

    const parsed = JSON.parse(text);
    recordNegotiatedVersion(parsed, isInitialize);
    writeStdout(parsed);
  } catch (err) {
    const isAbort = err && err.name === "AbortError";
    const message = isAbort
      ? `Upstream request timed out after ${timeoutMs}ms`
      : `Upstream transport error: ${err instanceof Error ? err.message : String(err)}`;
    if (hasRequestId(payload)) {
      writeStdout(makeJsonRpcError(getErrorId(payload), -32000, message));
    } else {
      process.stderr.write(`redlectern-mcp: ${message}\n`);
    }
  } finally {
    clearTimeout(timer);
  }
}

process.stdout.on("error", (err) => {
  if (err && err.code === "EPIPE") {
    process.exit(0);
  }
  process.stderr.write(`redlectern-mcp: stdout error: ${err.message}\n`);
  process.exit(1);
});

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) {
    return;
  }

  let payload;
  try {
    payload = JSON.parse(trimmed);
  } catch {
    writeStdout(makeJsonRpcError(null, -32700, "Parse error: invalid JSON"));
    return;
  }

  const isInitialize = Boolean(
    payload && typeof payload === "object" && !Array.isArray(payload) && payload.method === "initialize",
  );

  const task = forwardMessage(payload).finally(() => {
    inFlight.delete(task);
  });
  inFlight.add(task);

  if (isInitialize) {
    initPromise = task;
  }
});

rl.on("close", async () => {
  await Promise.allSettled(Array.from(inFlight));
  process.exit(0);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    rl.close();
  });
}
