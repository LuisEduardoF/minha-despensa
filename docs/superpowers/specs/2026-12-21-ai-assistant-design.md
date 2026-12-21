# AI assistant via OpenRouter: names, categories, pantry chat

Date: 2026-12-21 · Status: draft for approval

## Intent

Two chores eat time when adding a receipt: turning receipt text (`REFR C COLA Z/AC 2L`) into a clean product
name, and picking a category by hand (the form always defaults to "Mercearia"). Today naming is a manual queue
run by an agent on the laptop (`server/names.py`). The user also wants to ask quick questions about recipes and
purchases from inside the app.

Goal: an LLM, reached through OpenRouter with the user's own key stored on the phone, that
1. pre-fills **name + category** for new receipt lines, and
2. powers a small **chat bubble** that answers questions about recipes, stock and purchase history.

## Goals

- New receipt lines arrive with a clean name (style from `CLAUDE.md` → "Naming style") and one of the 11 app
  categories, ready to review in the existing form.
- Chat answers "what can I cook with what I have", "what's running low", "where is coffee cheapest", "how much
  did I spend this month", in Portuguese by default.
- Works anywhere the phone has internet; the laptop is not required.

## Non-goals

- No AI on the laptop server; `server/names.py` keeps working as is for anyone who still wants it. (The laptop
  `names` queue will keep listing raw texts the phone already named; harmless, nothing reads it but the agent.)
- No saved chat history (lives until the chat is closed / app reloads).
- No markdown rendering in chat (the model is told to answer in plain text).
- No AI in "Editar produto", no AI receipt OCR, no streaming responses.
- No model picker list: a free-text model field is enough.

## Anti-goals (failure even if it "works")

- The AI silently overwrites something the user typed or a product already linked to history.
- A bad/hostile model answer breaks the form, stores an invalid category, or injects HTML.
- Without a key (or offline), the app behaves differently from today.
- The key leaves the phone except in requests to OpenRouter (not in backups, not to the laptop).

## Constraints

- Static PWA on GitHub Pages, no build step, plain ES modules in `dist/`; data in IndexedDB.
- OpenRouter allows browser calls (verified: preflight returns `access-control-allow-origin: *`).
- OpenRouter keys cannot be restricted by domain; protection is a per-key credit limit set by the user in
  OpenRouter settings (e.g. US$2/month). OpenRouter does not store prompts unless the user opts in.
- Structured JSON (`response_format: json_schema`) is supported per model/endpoint; send
  `provider: {require_parameters: true}` so OpenRouter routes only to endpoints that honor it.
- Service worker precaches by list and is cache-first: new files must be added and `CACHE_NAME` bumped.

## Approaches considered

| | Where the key lives | Trade-off |
|---|---|---|
| **A (chosen)** | On the phone (localStorage), phone calls OpenRouter directly | Works with laptop off, receipt form and stock are already on the phone; key readable by anyone with the unlocked phone → mitigated by per-key spend cap |
| B | On the laptop, new `/suggest` and `/chat` endpoints | Key hidden, but nothing works unless laptop is on and on Tailscale, including when entering a receipt |

Provider: started as Google Gemini direct; the user switched to **OpenRouter** (one key, any model). The default
model is still a Google one.

## Design

### Settings (Meus dados)

A new `<details>` "Assistente (OpenRouter)" next to "Notebook", same pattern as the server field:
- `Chave da API` (password input) → `localStorage.ai_key`
- `Modelo` → `localStorage.ai_model`, default `google/gemini-3.5-flash-lite` (structured outputs, ~US$0.30/2.50
  per M tokens, ≈R$0.02 per receipt)
- `Salvar e testar`: one tiny request; toast "Assistente conectado" or the mapped error.
- Hint text: set a monthly credit limit on this key in OpenRouter; the key stays only on this device and is
  not included in the backup.

Empty key = feature off: no bubble, no suggestions, current behavior unchanged.

### New module `dist/ai.js`

- `ask(messages, {schema, timeout})` → `fetch('https://openrouter.ai/api/v1/chat/completions')` with
  `Authorization: Bearer <key>`, `model`, `messages`, optional `response_format` json_schema + `provider:
  {require_parameters: true}`. Maps errors to Portuguese: 401 key invalid, 402 no credits, 429 limit,
  network/timeout. Returns the message text.
- `names(lines, categories, known)` → one request; system prompt = the naming style from `CLAUDE.md`
  (type → brand → variant → size, expand abbreviations, sizes `2L`/`500g`, no size for loose produce, drop
  store codes) + the category list + a sample of known product names to reuse exactly. Input: `[{raw, unit}]`.
  Schema: `{items: [{raw, name, cat}]}`.
- `clean(answer, lines, categories)` (pure, tested) → keeps only entries whose `raw` matches a requested line,
  `name` is a non-empty string ≤160 chars, `cat` is one of the categories; everything else is dropped (that
  line keeps today's suggestion). This is the trust boundary.
- `context(book, list)` (pure, tested) → compact plain-text snapshot for chat: stock (name, category, amount
  left, unit, last price) and purchase lines (date, store, name, qty, unit, total). `shortcut:` cap at the most
  recent ~1500 purchase lines; upgrade to summarizing/aggregating if history outgrows that.

### Receipt form flow

After `drawDraft()` renders the lines (photo, pasted text, QR or XML), if a key is set:
1. Collect every row **not** linked to history (`.existing` empty). Rows whose name came from the laptop's
   learned names are sent too (the laptop gives names but no categories); for those the AI's name is ignored
   and only its category is used. *(Builder-check call.)*
2. Show a small status in the items panel: "Sugerindo nomes…"; one `names()` call for all of them.
3. On answer (and only if the same draft is still open, checked with the existing `job` counter): for each
   row, replace `.name` / `.category` **only if the user has not edited that field** since render.
   If the resulting name equals a saved product (same `key(name, unit)`), show that product's category instead
   of the AI's, because `saveDraft()` keeps the saved product's category anyway; the "Vincular ao histórico"
   select is never touched by the AI. *(Builder-check call.)*
4. On failure: status shows the short error; the form stays as today. Saving never waits for the AI.

### Chat bubble

```
                         ┌───────────────────────────┐
                         │ Assistente            ×   │
                         │ você: o que dá pra fazer? │
                         │ Com arroz, tomate e ovo…  │
                         │ [ pergunte algo…     ➤ ]  │
                         └───────────────────────────┘
                                              ( 💬 )  ← fixed, bottom-right, only when a key is set
```
- Opens in the existing `<dialog>` (`dialog()` helper) so focus/escape/accessibility come for free.
- First message carries a system prompt (pantry assistant, Portuguese, plain text, short answers, say so when
  the data doesn't contain the answer) + `context(book, list)`; then the running conversation.
- Answers rendered with `textContent` (`white-space: pre-wrap`), never `innerHTML`.
- Bubble hidden while a draft receipt is open (it would cover the Save button).

### Files touched

- `dist/ai.js` (new), `dist/app.js` (settings, draft fill, bubble/chat), `dist/style.css` (bubble, chat lines),
  `dist/sw.js` (precache `./ai.js`, bump `CACHE_NAME` to `despensa-v6`).
- `test/ai.test.mjs` (new): `clean()` drops bad categories/unknown raws/empty names; `context()` caps lines and
  includes stock.
- `CLAUDE.md` / `AGENTS.md`: one short section on the assistant (where the key lives, default model, test file
  in the test command).

## Left to the builder

- Exact prompt wording, the number of known names sent as examples, how "user edited this field" is tracked
  (e.g. a `data-touched` flag on input), status/error copy, bubble styling consistent with `style.css`.

## Revision (2026-12-21, after user feedback)

Replaces "Receipt form flow" above.

- **Normalize right after extraction, before the form opens** (photo, XML, "Ler texto novamente", and a hand-typed
  line once its description is filled and its name is empty). The loading screen says "Padronizando nomes com o
  assistente…"; timeout 20 s, then the form opens with the offline suggestion and a short notice. Why: the user
  wants the saved receipt to be clean with no later reprocessing; filling after the form opened let a quick Save
  store raw names.
- **Store name too**, in the same request: short trade name (`Supermercados BH`, no razão social/CNPJ/LTDA),
  reusing a saved store name exactly. Branches are not kept apart (my call; the user can ask for that).
- **No reprocessing:** lines linked to history, texts already asked this session and stores already saved or
  already asked are never sent; a receipt with only known products makes no request.
- **Doubt:** each answer carries `sure` and, when unsure, 3 `options` (best first). Unsure lines are outlined and
  show the options as chips above "Nome do produto" (first option pre-filled); the store gets the same chips.
  "Vincular ao histórico" stays the way to pick a saved product. Saving is not blocked.
- Dropped: after-render fill and the "user touched this field" tracking; no retroactive cleanup button.
