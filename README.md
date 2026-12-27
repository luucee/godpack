# Godpack

App web installabile per iPhone 8 (iOS 16) che scansiona carte Pokémon italiane, tiene l'inventario e segue i prezzi Cardmarket.

## Metterla sull'iPhone

Serve un indirizzo `https://` (la fotocamera di Safari non funziona altrimenti). Con GitHub Pages: **Settings › Pages › Deploy from a branch**, ramo `main`, cartella `/docs`. Poi sull'iPhone:

1. apri l'indirizzo in Safari;
2. tocca Condividi, poi **Aggiungi alla schermata Home**;
3. apri l'app dall'icona e consenti la fotocamera.

Usa sempre l'icona: i dati di Safari e quelli dell'app installata sono separati.

## Come funziona

- **Una carta alla volta**: la fotocamera riconosce di continuo. Quando la cornice diventa verde si accende **Aggiungi**: nulla entra in collezione finché non lo tocchi. Suoni ed effetti segnano le fasi; l'altoparlante in alto li spegne.
- **Più carte insieme**: la griglia in alto apre la scansione di una pagina (3 × 3, 2 × 2 o 3 in fila), dal vivo o da una foto. Le carte affidabili entrano da sole, le altre vanno in **Da confermare**.
- **Riconoscimento**: ogni carta del catalogo ha un'impronta di 128 byte del disegno (`docs/data/art.bin`). L'impronta trova la carta; nome e numero, letti con Tesseract, decidono fra quelle che si somigliano. Tutto sul telefono.
- **Affidabilità**: una percentuale ricavata da quattro indizi (disegno, distacco dalla seconda, numero, nome). Pesi e soglia, che parte dal 95%, si adattano a conferme e correzioni.
- **La tua foto**: ritagliata sull'immagine del catalogo e uniformata nella luce, si vede nella scheda della carta. Le icone usano sempre l'immagine del catalogo.
- **Rimuovere**: scorri una carta verso sinistra. Per qualche secondo puoi annullare.
- **Prezzi**: guida prezzi giornaliera di Cardmarket, ripubblicata dall'API gratuita TCGdex. L'API ufficiale di Cardmarket non è aperta ai privati.
- **Dati**: collezione e foto (circa 0,25 MB a carta) restano nel telefono (IndexedDB). La copia di sicurezza, con o senza foto, si fa da *Altro*.

## Limiti

Del catalogo TCGdex (21.437 carte):

- 912 carte non hanno un'immagine utilizzabile: si riconoscono solo da nome e numero, finché non confermi una tua foto, che da quel momento fa da riferimento.
- 6.728 sono presenti solo in inglese: molte non sono mai uscite in italiano, per altre manca la traduzione.
- 796 non sono collegate a Cardmarket e restano senza prezzo; in 10.742 versioni diverse (normale, reverse) condividono la stessa scheda prodotto.
- La guida prezzi non distingue lingua e condizione. Per una carta di pregio imposta «Il tuo prezzo».

Del metodo:

- Collezione Classica del 30° e Gran Festa Collezione Classica portano il numero dell'originale: l'app chiede sempre quale delle due hai.
- Con lo stesso disegno in più espansioni serve leggere il numero: in una pagina da nove è spesso troppo piccolo, quindi chiede conferma.
- Lo storico dei prezzi cresce di un punto per ogni giorno in cui apri l'app: iOS non aggiorna le app web in background.

Come migliorarlo: segnalare a [TCGdex](https://github.com/tcgdex/cards-database/issues) immagini e dati mancanti, oppure aggiungere una seconda fonte di immagini per le 912 carte.

## Prove

Tutte su immagini di carte rese storte, sfocate e con riflessi, con una fotocamera simulata. **Non è stato provato su un iPhone 8 fisico.**

| Prova | Risultato |
|---|---|
| Carta singola | 170 su 174 riconosciute con certezza, nessuna sbagliata |
| Dal vivo, tre sfondi, processore fino a 4 volte più lento | 21 su 21, entro 0,4 s da carta ferma |
| Pagine 3 × 3 su tavolo, nel raccoglitore, da libreria | 167 su 169 giuste; 147 entrate da sole, nessuna sbagliata |
| Carte mai viste durante la taratura, solo disegno | 96,9% al primo posto; sopra il 95% di affidabilità ne è giusto il 99,2% |

## Sviluppo

```bash
npm start   # http://localhost:8080
npm test
```

Aggiornare il catalogo quando esce un set nuovo:

```bash
git clone --depth 1 https://github.com/tcgdex/cards-database.git /tmp/cards-database
python3 -I tools/build_catalog.py /tmp/cards-database
```

Poi ricalcola le impronte dalle miniature TCGdex, una per carta con nome `<id>.webp` (servono numpy e Pillow):

```bash
python3 -I tools/build_art.py docs/data/catalog.json <cartella-miniature> docs/data/art.bin
```

Dopo ogni modifica alza la versione in `docs/js/version.js` e in `docs/sw.js`: `npm test` controlla che coincidano.

## Licenze

Catalogo ricavato da TCGdex (MIT), OCR con Tesseract (Apache 2.0): testi completi in [docs/LICENZE-TERZE-PARTI.txt](docs/LICENZE-TERZE-PARTI.txt). Il repository non contiene immagini di carte né prezzi, solo impronte numeriche: l'app li carica da TCGdex quando la usi.

Progetto personale e non commerciale, non affiliato a Nintendo, The Pokémon Company, Cardmarket o TCGdex. Pokémon e i nomi delle carte sono marchi dei rispettivi titolari.
