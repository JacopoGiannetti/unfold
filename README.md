# Unfold

Due prodotti sullo stesso motore:

- **Motion**: la descrizione di un processo (testo, slide, documento) diventa un'animazione isometrica su misura, da scaricare come video MP4 1920×1080 per PowerPoint o da condividere con un link.
- **Reports**: un Excel o un CSV, più presentazione o note di contesto, diventano un report web animato. I numeri restano legati alle celle: con il file del mese dopo il report si aggiorna senza altre chiamate al modello.

Lo stile si sceglie tra cinque preset o si carica una volta come brand kit (logo, template PowerPoint, font) e resta salvato.

## Struttura

```
engine/    grafici e schemi animati (visuals.js), kit delle scene isometriche (iso.js), stile e runtime delle pagine generate
worker/    servizio Python: estrazione, dati, Claude, impaginazione, controllo nel browser, video
web/       webapp Next.js: sito, creazione, studio con chat, libreria
examples/  storyboard di esempio (usato per le anteprime dello stile)
DESIGN.md  regole di design del sito e dell'app: da leggere prima di toccare l'interfaccia
```

Percorsi di un lavoro (`worker/src/unfold_worker/pipeline.py`):

- Stile: brand kit salvato o preset (nessuna chiamata) → solo se si caricano riferimenti o file di brand senza kit, una chiamata breve.
- Motion composto (predefinito, `craft: fast`): tre passi brevi al posto della scrittura del codice (`staging.py`). 1) pianta e racconto: zone di grandezza e tipo diversi su una griglia, collegamenti, protagonisti, una riga di regia per passo; 2) arredo di ogni zona, una chiamata per zona; 3) azioni di ogni passo e inquadratura. I passi 2 e 3 partono in parallelo. Ne esce una descrizione (`ScenePlan`) che il motore disegna (`scene_templates/plan.js`, col catalogo di oggetti di `stage.js`; composizione in `templates_scene.py`). Regole di semplicità: un solo protagonista (un secondo solo se la fonte ha un secondo caso), 3–5 zone, al massimo 4 azioni per passo; il percorso non lo dichiara il modello, lo traccia e lo numera il motore dove il protagonista passa davvero. Misurato l'11 dic 2026 dal sito locale: 12–14 s e circa 0,06 $ per animazione, modifiche in chat 10 s. Se la descrizione non valida o la scena non parte, si passa da solo al percorso su misura. Le animazioni fatte con la versione precedente (stazioni in fila, `MotionSpec`) restano leggibili.
- Motion su misura (`craft: custom`): regia della scena (1 chiamata) → codice della scena (1 chiamata) → prova nel browser → revisione a schermo (1 chiamata) → pagina. Circa 5 minuti e 0,6 $. Il video si registra a richiesta, fotogramma per fotogramma (`video.py`).
- Reports: storyboard con riferimenti alle celle (1 chiamata) → valori letti dai fogli (`data.py`) → pagina, visibile subito → revisione visiva (1 chiamata).

Moduli nuovi del worker: `presets.py` (stili pronti), `kits.py` (brand kit), `data.py` (fogli e riferimenti `=Foglio!A1`), `video.py` (MP4).

Variabili utili: `UNFOLD_MODEL`, `UNFOLD_MODEL_FAST` (tema dai file di brand), `UNFOLD_REVIEW_ROUNDS` (revisione dei report, 1 se non impostata),
`UNFOLD_MOTION_EFFORT` e `UNFOLD_MOTION_REFINE` (Motion su misura), `UNFOLD_MODEL_MOTION` e `UNFOLD_MOTION_FAST_EFFORT` (Motion veloce: predefiniti il modello veloce e `low`), `UNFOLD_BROWSER_CHANNEL=chrome` per usare il Chrome installato al posto del Chromium di Playwright.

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

Gli utenti si registrano con email e password (archivio locale SQLite in `worker/data/unfold.db`, da sostituire con un servizio gestito su GCP). Ogni lavoro generato ha un link unico `/d/<codice>` servito dal worker: chi lo apre vede solo la dashboard, con una pagina neutra per il PIN se impostato. Le pagine pubbliche non vengono indicizzate.

In produzione impostare `UNFOLD_SECRET` (chiave per i cookie di sblocco), `UNFOLD_SECURE_COOKIES=1` (solo https) e `NEXT_PUBLIC_SHARE_BASE` (dominio dei link condivisi).
