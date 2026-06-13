# Banyan REST API

Programmatic access to everything the UI can do: create notebooks, ingest sources,
ask grounded questions, and export with citations intact. NotebookLM has no public
API — this is ours.

## Authentication

Create a key in the web UI (home page → **API keys**). Pass it on every request:

```
Authorization: Bearer bny_…
```

Keys are stored hashed; the plaintext is shown only once at creation.
Base URL below assumes local dev: `http://localhost:3000`.

## Endpoints

### List notebooks

```bash
curl -H "Authorization: Bearer $BANYAN_KEY" http://localhost:3000/api/v1/notebooks
```

→ `{ "notebooks": [{ "id", "title", "emoji", "created_at", "source_count" }] }`

### Create a notebook

```bash
curl -X POST -H "Authorization: Bearer $BANYAN_KEY" -H "Content-Type: application/json" \
  -d '{"title": "Climate papers"}' \
  http://localhost:3000/api/v1/notebooks
```

→ `201 { "id", "title" }`

### Get a notebook (with sources)

```bash
curl -H "Authorization: Bearer $BANYAN_KEY" http://localhost:3000/api/v1/notebooks/NOTEBOOK_ID
```

→ `{ "notebook": {…}, "sources": [{ "id", "title", "type", "origin", "status", "char_count" }] }`

### Delete a notebook

```bash
curl -X DELETE -H "Authorization: Bearer $BANYAN_KEY" http://localhost:3000/api/v1/notebooks/NOTEBOOK_ID
```

### Add a source

By URL (fetched, cleaned, chunked, embedded):

```bash
curl -X POST -H "Authorization: Bearer $BANYAN_KEY" -H "Content-Type: application/json" \
  -d '{"url": "https://example.com/paper"}' \
  http://localhost:3000/api/v1/notebooks/NOTEBOOK_ID/sources
```

By raw text:

```bash
curl -X POST -H "Authorization: Bearer $BANYAN_KEY" -H "Content-Type: application/json" \
  -d '{"text": "…document text…", "title": "Field notes"}' \
  http://localhost:3000/api/v1/notebooks/NOTEBOOK_ID/sources
```

→ `201 { "sourceId", "chunkCount" }` — file (PDF) upload is web-UI only for now.

### Query everything (cross-notebook)

Grounded Q&A across **all** notebooks at once. Citations carry `notebookId` /
`notebookTitle` so you know which notebook each fact came from.

```bash
curl -X POST -H "Authorization: Bearer $BANYAN_KEY" -H "Content-Type: application/json" \
  -d '{"question": "What do my sources say about X?"}' \
  http://localhost:3000/api/v1/query
```

→ `{ "answer": "…[1]…", "citations": [{ "n", "sourceId", "sourceTitle", "notebookId", "notebookTitle", "snippet" }] }`

### Query a notebook (grounded Q&A)

Stateless: answers only from the notebook's sources, with citations. Does not
appear in the notebook's chat history.

```bash
curl -X POST -H "Authorization: Bearer $BANYAN_KEY" -H "Content-Type: application/json" \
  -d '{"question": "What are the main findings?"}' \
  http://localhost:3000/api/v1/notebooks/NOTEBOOK_ID/query
```

→ `{ "answer": "…with inline [1] citations…", "citations": [{ "n", "sourceId", "sourceTitle", "snippet" }] }`

**Choosing a model:** any endpoint that calls an LLM (`query`, `studio`, `audio`, and the chat/ask routes) accepts an optional `"model"` field. Claude models (`claude-opus-4-8`, `claude-sonnet-4-6`, `claude-haiku-4-5`) run natively on `ANTHROPIC_API_KEY`. Any other model (e.g. `openai/gpt-5.1`, `google/gemini-2.5-pro`, `meta-llama/llama-3.3-70b-instruct`) routes through **OpenRouter** and requires `OPENROUTER_API_KEY`. Omit `model` to use the default (`claude-opus-4-8`).

### Studio outputs

Generate a grounded studio document from the notebook's sources. `kind` is one of
`study_guide`, `faq`, `timeline`, `briefing`.

```bash
curl -X POST -H "Authorization: Bearer $BANYAN_KEY" -H "Content-Type: application/json" \
  -d '{"kind": "study_guide"}' \
  http://localhost:3000/api/v1/notebooks/NOTEBOOK_ID/studio
```

→ `201 { "id", "kind", "title", "content" (Markdown), "created_at" }`

List previously generated outputs:

```bash
curl -H "Authorization: Bearer $BANYAN_KEY" http://localhost:3000/api/v1/notebooks/NOTEBOOK_ID/studio
```

→ `{ "outputs": [{ "id", "kind", "title", "content", "created_at" }] }`

(Requires `ANTHROPIC_API_KEY` on the server — this endpoint calls Claude.)

### Audio Overview

Generate a two-host podcast **script** from the notebook's sources. `tone` is one of
`conversational`, `energetic`, `formal`, `deepdive`; `length` is `short`, `medium`, or
`long`. (Text-to-speech is rendered in the browser via the Web Speech API — the API
returns the script, not an audio file.)

```bash
curl -X POST -H "Authorization: Bearer $BANYAN_KEY" -H "Content-Type: application/json" \
  -d '{"tone": "conversational", "length": "medium"}' \
  http://localhost:3000/api/v1/notebooks/NOTEBOOK_ID/audio
```

→ `201 { "id", "title", "tone", "length", "turns": [{ "speaker", "text" }], "created_at" }`

List previously generated overviews: `GET /api/v1/notebooks/NOTEBOOK_ID/audio`.

(Requires `ANTHROPIC_API_KEY` on the server — this endpoint calls Claude.)

### Export

Everything — sources, full chat with citations, notes:

```bash
# JSON (default)
curl -H "Authorization: Bearer $BANYAN_KEY" http://localhost:3000/api/v1/notebooks/NOTEBOOK_ID/export
# Markdown
curl -H "Authorization: Bearer $BANYAN_KEY" "http://localhost:3000/api/v1/notebooks/NOTEBOOK_ID/export?format=markdown"
```

## Errors

Plain JSON, conventional status codes: `401` missing/invalid key, `404` unknown
notebook, `400` bad input, `500`/`502` upstream failures — always `{ "error": "…" }`.
