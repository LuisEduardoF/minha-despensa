# Minha despensa: agent notes

Static PWA in `dist/` (no build step; files are served as-is from GitHub Pages) plus an optional laptop server in `server/`.

## Tests
- `node --test test/names.test.mjs test/reader.test.mjs test/ai.test.mjs` (list the files: the bare `test/` form fails on Node 24)
- `uv run --with opencv-python-headless --with numpy python -m unittest discover -s server -p 'test_*.py'` (plain `python3` works too; it skips the OpenCV test)

## Laptop server
- Needs `sudo apt install tesseract-ocr tesseract-ocr-por` once; Python deps come from `uv`.
- Better OCR: put tessdata_best models in `$DESPENSA_DATA/tessdata/` (used automatically as `por+eng`):
  `mkdir -p ~/despensa-data/tessdata && cd $_ && for l in por eng; do curl -sLO https://github.com/tesseract-ocr/tessdata_best/raw/main/$l.traineddata; done`
- Tuning: `~/despensa-data/tuning/tune.py` scores preprocessing/model variants against hand transcriptions of real receipts (kept out of git).
- `uv run server/server.py`: listens on 127.0.0.1:8787, data in `server/data/` (photos + `despensa.db`).
- Expose it to the phone with Tailscale (`tailscale serve --bg 8787`) and paste the https address in the app under Meus dados → Notebook.
- Allowed web origins: `DESPENSA_ORIGINS` (comma-separated, default `https://luiseduardof.github.io`).

## Assistant (OpenRouter)
- `dist/ai.js`: optional; the user pastes an OpenRouter key under Meus dados → Assistente (stored in `localStorage.ai_key`, not in backups, sent only to OpenRouter). Default model `google/gemini-3.1-flash-lite`, editable there.
- Right after a receipt is read (photo, XML, "Ler texto novamente", or a line typed by hand) and before the form opens, one request normalizes product names + categories and the store name, so what gets saved is already clean. Lines linked to history, texts already asked this session and stores already saved are never sent. When the model is unsure it returns 3 options, shown as chips; "Vincular ao histórico" still picks a saved product. Answers are checked by `clean()`.
- The 💬 bubble answers questions using stock + purchase history.
- The key is protected only by its OpenRouter spending limit (every github.io page of the account shares the origin).

## Normalizing product names (laptop database)
Receipts the phone sends to the laptop are stored in `server/data/despensa.db` with the full receipt text
(e.g. `REFR C COLA Z/AC 2L`). When asked to "normalize the names" / "normaliza os nomes":

1. `python3 server/names.py pending`: receipt texts still without a clean name (with store, units, times seen).
2. `python3 server/names.py known`: clean names already chosen. Reuse one exactly when it is the same product.
3. Write one clean name per pending text and save them all at once:
   `python3 server/names.py set < answers.json`, where `answers.json` is `[{"raw": "<exact pending raw>", "name": "<clean name>"}]`.

Naming style (Portuguese, how the product is called in a shopping list):
- Type first, then brand, then variant, then size: `Refrigerante Coca-Cola Zero 2L`, `Leite Integral Piracanjuba 1L`.
- Expand receipt abbreviations (REFR → Refrigerante, LTE → Leite, DET → Detergente, Z/AC → Zero).
  Keep real brand spelling (Coca-Cola, Ypê, Nestlé) and accents.
- Sizes: `2L`, `1,5L`, `500ml`, `500g`, `1kg`, multipacks `12x350ml`. Leave the size out for loose produce sold by weight (`Tomate`, `Laranja Pera`).
- Drop store codes, OCR noise and repeated words (`REFRES` at the end just repeats "Refrigerante").
- If a text is unreadable OCR noise, skip it (leave it pending) rather than guess.
- Never edit the database with raw SQL; use `names.py` so keys stay consistent with the phone.

The phone fetches these names from `GET /names` and uses them to pre-fill "Nome do produto"; `dist/names.js` (`tidy`) is only the offline fallback.
