# Design di Unfold (sito e app)

Regole per chi tocca l'interfaccia in `web/`. Vengono dal playbook di design e dalle note sugli skill
(Hallmark, Emil Kowalski, Impeccable) nel vault Obsidian di Jacopo, cartella `Trasversale/Design e video prodotto`.
Le pagine *generate* per gli utenti hanno i loro temi (`worker/src/unfold_worker/presets.py`) e non seguono questo file.

## L'idea
**La slide si apre e dentro c'è un film.** Il grigio è il mondo delle slide; il colore caldo è quello che ne esce.
- Oggetto protagonista: la slide di elenchi puntati della hero.
- Mossa-firma: il bordo della slide si trascina e sotto gira un'animazione vera del motore (`components/Fold.tsx`). Non è un'immagine.
- Test dello scambio: con il logo di un concorrente il gesto dell'aprire non avrebbe senso. Se una pagina nuova lo supera senza stonare, manca l'idea.

## Token (tutti in `:root` di `web/src/app/globals.css`)
- Carta `--paper` bianco; inchiostro `--ink`; grigio slide `--slide`; un solo colore `--hot` (#FF4A1C), usato a campo pieno e mai timido.
- Testo sul colore sempre `--ink`. Per testo colorato su bianco usare `--hot-ink`.
- Display Sora 600, testo Instrument Sans. Nessun'altra famiglia. Testo da 15 px in su, corpo 17 px.
- Raggi `--r` 16 px e `--r-s` 10 px. Pulsanti a pillola: uno stile principale (`.btn`), uno secondario (`.btn.ghost`), il link (`.link-btn`).

## Movimento
- Curve: `--ease-out` per entrate e risposte, `--ease-in-out` per ciò che si sposta sullo schermo. Mai `ease-in`, mai `transition: all`.
- Si animano solo `transform`, `opacity`, `clip-path` e colori. Pressione dei pulsanti: `scale(.97)` in 160 ms.
- Interfaccia sotto i 300 ms. Fa eccezione la prima apertura della slide (1,1 s, una volta sola).
- Hover solo dentro `@media (hover:hover) and (pointer:fine)`. Ogni animazione ha la versione per `prefers-reduced-motion`.
- Nell'app (creazione, studio, libreria) il movimento è minimo: sono schermate che si usano, non che convincono.

## Cose che non si fanno
- Eyebrow, etichette in maiuscolo spaziato, etichette in monospazio decorative.
- Una parola colorata o in corsivo dentro un titolo.
- Emoji come icone, card dentro card, finestre di browser disegnate, gradienti viola-blu.
- Numeri, testimonianze, loghi o conteggi inventati. I dati di esempio si dichiarano come esempio.
- Titolo centrato sopra tre card. I due prodotti sono due campi pieni, non due card.

## Misure
- Hero: titolo di 7 parole al massimo, una frase, una o due azioni, tutto visibile a 1280 × 800 insieme all'oggetto.
- Contenitore `.wrap` a 1240 px, centrato. `overflow-x: clip` su `html` e `body`.
- Ogni elemento interattivo ha `:focus-visible`. La slide si apre anche da tastiera (frecce, Home, Fine).

## Prima di consegnare
Guardare la pagina resa, non il codice: 1280 × 800 e 390 di larghezza. `npx eslint src` e `npm run build` puliti.
