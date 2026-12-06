<p align="center">
  <a href="https://redlectern.com">
    <img src="assets/banner.png" alt="RedLectern — The largest free library of books to read online" width="100%">
  </a>
</p>

# RedLectern

RedLectern (https://redlectern.com) is the largest free library of books to read online—built for clean, distraction-free reading in your browser or on iPhone, alongside free narrated audiobooks, word-by-word read-along editions, and a public MCP server for AI assistants, with no sign-in, waitlists, or ads.

<p>
  <a href="https://redlectern.com">Website</a> ·
  <a href="#public-mcp-server">MCP Server</a> ·
  <a href="#connect-your-ai-assistant">Client Setup</a> ·
  <a href="#mcp-tool-reference">Tool Reference</a> ·
  <a href="#plain-text-http-api">Plain-Text API</a> ·
  <a href="packages/redlectern-mcp">Stdio Bridge</a> ·
  <a href="#official-links">Official Links</a>
</p>

## Highlights

- **Free, distraction-free reading** — Open any book directly in your browser or on iPhone with no account, waitlists, or ads.
- **Narrated audiobooks & word-synced read-along editions** — Listen to free audiobooks or follow along word by word as you read.
- **Public MCP server (`https://redlectern.com/mcp`)** — Six read-only Model Context Protocol tools over Streamable HTTP with no API key or authentication required.
- **Plain-text HTTP endpoints (`https://redlectern.com/for-assistants`)** — Search the catalog and retrieve Markdown or plain-text chapters with standard HTTP `GET` requests and no JavaScript.
- **Zero-dependency stdio bridge (`packages/redlectern-mcp`)** — Tiny Node.js (`>=18`) bridge so stdio-only MCP clients can connect directly to `https://redlectern.com/mcp`.

---

## Public MCP Server

| Property | Value |
| --- | --- |
| **Endpoint** | `https://redlectern.com/mcp` |
| **Transport** | Streamable HTTP (`POST`, JSON-RPC 2.0) |
| **Authentication** | None (public, read-only, no API key required) |
| **Protocol Version** | `2025-03-26` |
| **Server Info** | `redlectern` (`RedLectern library`, `v1.0.0`) |
| **Registry Manifest** | [`server.json`](server.json) |
| **Tools** | `search_books`, `get_book`, `get_chapter_text`, `find_passage`, `search_quotes`, `find_audiobook` |

All six tools are read-only, idempotent, and non-destructive (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: false`).

---

## Connect Your AI Assistant

### Claude Code

Add RedLectern in one command:

```bash
claude mcp add --transport http redlectern https://redlectern.com/mcp
```

Or add it to your project's `.mcp.json`:

```json
{
  "mcpServers": {
    "redlectern": {
      "type": "http",
      "url": "https://redlectern.com/mcp"
    }
  }
}
```

### Claude Desktop

**Option A — Remote MCP Connector (recommended):**
Open **Settings → Connectors → Add custom connector**, set the URL to `https://redlectern.com/mcp`, and leave authentication unset (no OAuth or API key needed).

**Option B — Local `claude_desktop_config.json` (stdio bridge):**
If you prefer file-based configuration, use the zero-dependency bridge in [`packages/redlectern-mcp`](packages/redlectern-mcp) (clone this repo and run `npm install -g ./packages/redlectern-mcp`, or point directly to `bin/cli.mjs`):

```json
{
  "mcpServers": {
    "redlectern": {
      "command": "redlectern-mcp"
    }
  }
}
```

Alternatively, with `mcp-remote`:

```json
{
  "mcpServers": {
    "redlectern": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://redlectern.com/mcp"]
    }
  }
}
```

### Cursor

Add to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{
  "mcpServers": {
    "redlectern": {
      "url": "https://redlectern.com/mcp"
    }
  }
}
```

### Windsurf

Add to `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "redlectern": {
      "serverUrl": "https://redlectern.com/mcp"
    }
  }
}
```

### ChatGPT

**In ChatGPT (Apps & Connectors):**
1. Open **Settings → Connectors** (or **Apps & Connectors**) and choose **Create / Add custom MCP connector**.
2. Set **Name** to `RedLectern`, **MCP Server URL** to `https://redlectern.com/mcp`, and **Authentication** to **No authentication**.

**In the OpenAI Responses API:**

```json
{
  "tools": [
    {
      "type": "mcp",
      "server_label": "redlectern",
      "server_url": "https://redlectern.com/mcp",
      "require_approval": "never"
    }
  ]
}
```

---

## MCP Tool Reference

Every tool returns both human-readable `content` text and typed `structuredContent` JSON.

### 1. `search_books` — Search RedLectern books

Find free books on `redlectern.com` by title or author words (`"title by author"` is supported, e.g. `"pride and prejudice by jane austen"`). Results are ordered most-read first and include the `book` slug used by `get_book`, `get_chapter_text`, and `find_passage`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `query` | `string` (1–200 chars) | Yes | Title or author words. |
| `language` | `string` (`^[a-z]{2,3}(-[a-z]{2,4})?$`) | No | Two- or three-letter language code (e.g., `en`, `fr`, `de`). |
| `audio_only` | `boolean` | No | Only return books that also have an audiobook. |
| `cursor` | `string` (`^\d{1,6}\.\d{1,5}$`) | No | `next_cursor` from a previous search result to paginate. |
| `limit` | `integer` (1–48, default `20`) | No | Maximum number of books to return. |

**Structured output:** `{ books: [{ book, title, authors, author, first_published_year, language, url, text_url, audiobook_url, scanned }], next_cursor, complete }`

### 2. `get_book` — Get one RedLectern book

Retrieve book facts, links, rights, and numbered sections (table of contents) for a single book. Accepts a RedLectern slug, a title, a Project Gutenberg ID (`pg84`), or an Open Library work ID (`OL10058W`). When a title matches multiple editions, the response lists choices so you can re-query with a verified slug and `kind: "slug"`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `book` | `string` (1–200 chars) | Yes | Slug, title, Gutenberg number (`pg84`), or Open Library work ID (`OL10058W`). |
| `kind` | `"slug" \| "title"` | No | Force lookup strictly as a slug or strictly as a title. |
| `contents_from` | `integer` (0–999999) | No | Pagination offset (`next_contents_from` from a previous call) for long tables of contents. |

**Structured output:** `{ book, title, authors, author, first_published_year, language, url, text_url, audiobook_url, scanned, sections: [{ number, printed_title, text_url }], section_count, next_contents_from, rights }`

### 3. `get_chapter_text` — Get the text of one section

Retrieve the Markdown text of one section of a book, together with the exact reader URL (including part and chapter fragment) and rights notices.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `book` | `string` (`^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$`) | Yes | Book slug returned by `search_books` or `get_book` (e.g., `pride-and-prejudice`). |
| `chapter` | `integer` (1–99999) | Yes | 1-based entry number in `get_book`'s `sections` list (counts front matter; not necessarily the printed chapter number). |
| `continue_from` | `string` | No | Continuation token returned by a previous call when a long section is split across chunks. |

**Structured output:** `{ book, title, section, section_count, printed_title, text, url, continue_from, next_section, rights }`

### 4. `find_passage` — Find a passage in one book

Locate a verbatim passage inside a single book and get the section, surrounding snippet, and exact paragraph deep-link URL (e.g., `https://redlectern.com/read/pride-and-prejudice#t7010fc1a29`). Case, accents, quotation marks, and punctuation are ignored; the passage must fall within one paragraph.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `book` | `string` (`^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$`) | Yes | Book slug (e.g., `pride-and-prejudice`). |
| `text` | `string` (12–500 chars) | Yes | Words of the passage to locate. |
| `limit` | `integer` (1–10, default `5`) | No | Maximum number of matching places to return. |

**Structured output:** `{ book, title, url, matches: [{ section, printed_title, snippet, url }], complete, rights }`

### 5. `search_quotes` — Search curated quotations

Search curated quotations from RedLectern's catalog by quotation words, book title, or author name. Every result includes an exact highlighted-range citation URL.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `query` | `string` (1–200 chars) | Yes | Words from the quotation, book title, or author. |
| `limit` | `integer` (1–20, default `10`) | No | Maximum number of quotations to return. |

**Structured output:** `{ quotes: [{ text, title, author, where, url }], count }`

### 6. `find_audiobook` — Find an audiobook

Find free narrated audiobooks on `redlectern.com` by title or author words, returning listening URLs, durations in minutes, language codes, and paired ebook links where available.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `query` | `string` (1–200 chars) | Yes | Title or author words. |
| `language` | `string` (`^[a-z]{2,3}(-[a-z]{2,4})?$`) | No | Two- or three-letter language code (e.g., `en`, `fr`, `de`). |
| `limit` | `integer` (1–20, default `10`) | No | Maximum number of audiobooks to return. |

**Structured output:** `{ audiobooks: [{ title, author, minutes, language, url, book_url }], count }`

---

### Quick `curl` Verification

Initialize a session and list available tools:

```bash
curl -sS -X POST https://redlectern.com/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1.0.0"}}}'

curl -sS -X POST https://redlectern.com/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'
```

Call `search_books` or `find_passage`:

```bash
curl -sS -X POST https://redlectern.com/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"search_books","arguments":{"query":"pride and prejudice by jane austen","limit":3}}}'

curl -sS -X POST https://redlectern.com/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"find_passage","arguments":{"book":"pride-and-prejudice","text":"truth universally acknowledged","limit":3}}}'
```

---

## Plain-Text HTTP API

RedLectern also exposes clean, JavaScript-free endpoints documented at [`https://redlectern.com/for-assistants`](https://redlectern.com/for-assistants):

```bash
# Search the catalog
curl -sS 'https://redlectern.com/find?q=pride+and+prejudice'

# Fetch a book's metadata and numbered contents list (Markdown)
curl -sS 'https://redlectern.com/text/pride-and-prejudice'

# Read a specific section as Markdown (section 3 = Chapter I, counting front matter)
curl -sS 'https://redlectern.com/text/pride-and-prejudice/3'

# Read the same section as plain text
curl -sS 'https://redlectern.com/text/pride-and-prejudice/3?format=txt'
```

Long sections and long tables of contents include a continuation URL at the end of each chunk so programs can paginate cleanly without missing text. When citing a book or passage, preserve the exact `/read/<slug>` URL, numbered part, and `#fragment` returned by the server.

---

## Stdio-to-Streamable-HTTP Bridge

For MCP clients that only speak stdio, [`packages/redlectern-mcp`](packages/redlectern-mcp) provides a zero-dependency Node.js (`>=18`) bridge that forwards newline-delimited JSON-RPC messages from `stdin`/`stdout` to `https://redlectern.com/mcp`:

```bash
node packages/redlectern-mcp/bin/cli.mjs --help
```

See [`packages/redlectern-mcp/README.md`](packages/redlectern-mcp/README.md) for installation, CLI flags, environment variables, and smoke-test instructions.

---

## Official Links

- **Website & Free Online Library:** https://redlectern.com
- **For Assistants & Plain-Text API Docs:** https://redlectern.com/for-assistants
- **Public MCP Endpoint:** `https://redlectern.com/mcp`
- **Hugging Face Read-Along Dataset:** https://huggingface.co/datasets/Writtenonwater99/redlectern-readalong-alignment
- **Bookshop.org Storefront:** https://bookshop.org/shop/redlectern
- **YouTube Channel:** https://www.youtube.com/@RedLectern
- **GitHub Repository:** https://github.com/writtenonwater99/redlectern-public

## License

Code, manifests, and documentation in this repository are released under the [MIT License](LICENSE). Books served by RedLectern are in the public domain in the United States or distributed under the license noted on each book's page.
