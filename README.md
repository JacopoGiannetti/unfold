# Unfold

Trasforma un documento (PDF, PPTX, DOCX, testo, immagini) in una dashboard HTML scorrevole,
animata e nello stile del cliente. Il risultato è un unico file HTML autocontenuto.

## Struttura

```
engine/    motore delle scene isometriche (scenes.js) + stile e runtime della pagina generata
worker/    servizio Python: estrazione, Claude (stile, storyboard, revisione), impaginazione, screenshot
web/       webapp Next.js: caricamento file, stile, opzioni, anteprima e download
examples/  storyboard di esempio (usato anche come demo e come esempio nel prompt)
tools/     script di sviluppo
```

Pipeline di un job: estrazione → tema (logo, template, riferimenti) → storyboard JSON (Claude) →
impaginazione (template + motore) → screenshot di ogni sezione → revisione visiva (Claude, fino a 2 giri) → file unico.

## Avvio in locale

1. Worker
   ```bash
   cd worker
   cp .env.example .env          # inserisci ANTHROPIC_API_KEY
   uv sync
   uv run playwright install chromium
   sudo .venv/bin/playwright install-deps chromium   # librerie di sistema, una volta sola
   uv run uvicorn unfold_worker.api:app --port 8787
   ```
2. Webapp
   ```bash
   cd web
   npm install
   npm run dev                   # http://localhost:3000
   ```
   Se il worker non è su localhost:8787 imposta `NEXT_PUBLIC_WORKER_URL`.

Senza chiave API funzionano comunque l'esempio (`/api/demo`) e il comando
`uv run unfold render ../examples/demo.story.json -o out.html`.

## Font

I font inclusi (worker/src/unfold_worker/assets/fonts) sono tutti con licenza SIL Open Font License,
utilizzabili anche in un prodotto commerciale. I font caricati dagli utenti restano sotto la loro responsabilità.

## Account e link pubblici

Gli utenti si registrano con email e password (archivio locale SQLite in `worker/data/unfold.db`, da sostituire con un servizio gestito su GCP). Ogni dashboard generata ha un link unico `/d/<codice>` servito dal worker: chi lo apre vede solo la dashboard, con una pagina neutra per il PIN se impostato. Le pagine pubbliche non vengono indicizzate.

In produzione impostare `UNFOLD_SECRET` (chiave per i cookie di sblocco), `UNFOLD_SECURE_COOKIES=1` (solo https) e `NEXT_PUBLIC_SHARE_BASE` (dominio dei link condivisi).
