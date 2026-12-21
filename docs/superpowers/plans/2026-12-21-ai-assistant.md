# AI assistant (OpenRouter) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pre-fill name + category for new receipt lines and add a pantry chat, using OpenRouter with a key stored on the phone.

**Architecture:** New pure-ish module `dist/ai.js` (fetch + prompt building + answer validation + chat context); `dist/app.js` wires settings, the draft form and a chat dialog. No server changes.

**Tech Stack:** Vanilla ES modules, no build step, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-21-ai-assistant-design.md`

## Global Constraints

- Default model `google/gemini-3.1-flash-lite` (chosen 2026-12-21: structured outputs, US$0.25/1.50 per M tokens, minimal reasoning by default).
- Endpoint `https://openrouter.ai/api/v1/chat/completions`, `Authorization: Bearer <key>`; JSON answers via `response_format: {type:'json_schema', json_schema:{name, strict:true, schema}}` + `provider:{require_parameters:true}`.
- Key in `localStorage.ai_key`, model in `localStorage.ai_model`; never in backups, never sent to the laptop.
- Model text is rendered with `textContent` only. Categories accepted only from the app's 11.
- UI copy in Portuguese. `sw.js` precaches `./ai.js`, `CACHE_NAME` → `despensa-v6`.

## Review Focus

- Model returns a category outside the list, an unknown `raw`, an empty/huge name, or non-JSON → line keeps today's suggestion (test: `clean` cases).
- Answer arrives after the user edited a name/category or left the draft → nothing they typed changes (guard: `data-touched`, `job` id).
- OpenRouter 401/402/429/offline → readable Portuguese error, form usable (test: `ask` error mapping).
- Very long purchase history → chat context capped (test: `context` cap).
- No key set → no bubble, no request, behavior identical to before (manual check in smoke run).

---

### Task 1: `dist/ai.js` + tests

**Files:** Create `dist/ai.js`, `test/ai.test.mjs`

**Interfaces (produces):**
- `DEFAULT_MODEL: string`
- `ask(key, model, messages, schema?) -> Promise<string>`: throws `Error` with Portuguese message (401 "Chave do OpenRouter inválida.", 402 "Sem créditos no OpenRouter ou limite da chave atingido.", 429 "Limite de uso do OpenRouter atingido. Tente de novo em instantes.", network/timeout).
- `guess(key, model, lines:[{raw,unit}], categories:string[], known:string[]) -> Promise<{[norm(raw)]: {name,cat}}>` (one request, validated by `clean`).
- `clean(answer, raws:string[], categories) -> {[norm(raw)]: {name,cat}}`
- `context(receipts, list, max=1500) -> string`, `chatPrompt(receipts, list) -> string` (system message incl. today's date).

- [ ] Tests: `clean` keeps a good entry keyed by `norm(raw)`; drops cat not in list, raw not requested, empty name, name >160; non-object answer → `{}`. `context` lists stock with qty>0 and caps purchase lines at `max`. `ask` with stubbed `fetch` returning 402 rejects with the 402 message; 200 returns `choices[0].message.content`.
- [ ] Run `node --test test/ai.test.mjs` → FAIL, implement, → PASS. Commit.

### Task 2: wire into the app

**Files:** Modify `dist/app.js`, `dist/index.html`, `dist/style.css`, `dist/sw.js`, `CLAUDE.md`, `AGENTS.md`

- [ ] Settings `<details>` "Assistente (OpenRouter)" in Meus dados: key (password), model, `Salvar e testar` (action `ai`).
- [ ] `guessed` map (norm(raw) → {name,cat} | null while pending). `addLine` uses `learned || guessed.name || tidy` for the name and `prev.cat || guessed.cat || 'Mercearia'` for the category.
- [ ] After `drawDraft` (not loading) and after `reparse`: `fill()` sends unlinked rows whose raw is not in `guessed`; on answer, for the same `job`, set untouched `.name` / `.category`; category = saved product's (same `key`) if any, else AI's. Status in `#aiStatus`.
- [ ] Bubble `#assist` (hidden unless key && !draft), action `chat` opens dialog with `#talk`, `#ask`, action `ask`; Enter sends; conversation reset each open.
- [ ] `sw.js` precache + v6; docs: test command includes `test/ai.test.mjs`, short "Assistant" section.
- [ ] All tests pass; commit.

### Task 3: smoke run + ship

- [ ] Serve `dist/`, Playwright with OpenRouter routed to a stub: settings save, receipt text paste → names/categories filled, chat answer shown, no-key state shows no bubble.
- [ ] Push branch, open PR (merge to `main` deploys via Pages workflow).
