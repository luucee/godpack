# Godpack

App web installabile per iPhone 8 (iOS 16) che scansiona carte Pokémon italiane, tiene l'inventario e segue i prezzi Cardmarket.

## Metterla sull'iPhone

Serve un indirizzo `https://` (la fotocamera di Safari non funziona altrimenti). Con GitHub Pages: **Settings › Pages › Deploy from a branch**, ramo `main`, cartella `/docs`. Poi sull'iPhone:

1. apri l'indirizzo in Safari;
2. tocca Condividi, poi **Aggiungi alla schermata Home**;
3. apri l'app dall'icona e consenti la fotocamera.

Usa sempre l'icona: i dati di Safari e quelli dell'app installata sono separati.

## Come funziona

- **Scansione**: l'app segue i bordi della carta dal vivo e scatta da sola appena è ferma e a fuoco. La foto, raddrizzata e migliorata, viene salvata subito.
- **Riconoscimento**: avviene dopo, in coda. Legge nome e numero con Tesseract sul telefono e li confronta con `docs/data/catalog.json`; nel dubbio confronta anche l'illustrazione. Le carte certe entrano da sole in collezione, le altre finiscono in "Da confermare".
- **Prezzi**: guida prezzi giornaliera di Cardmarket, ripubblicata dall'API gratuita TCGdex. L'API ufficiale di Cardmarket non è aperta ai privati.
- **Dati**: collezione e foto (circa 0,25 MB a carta) restano nel telefono (IndexedDB). La copia di sicurezza, con o senza foto, si fa da *Altro*.

## Limiti

- La guida prezzi di Cardmarket non distingue lingua e condizione. Per una carta di pregio imposta «Il tuo prezzo».
- Lo storico cresce di un punto per ogni giorno in cui apri l'app: iOS non aggiorna le app web in background.
- Riconoscimento provato su 192 immagini di carte rese storte, sfocate e con riflessi: 181 giuste al primo colpo, nessuna data per certa quando era sbagliata. Lo scatto automatico è stato provato con una fotocamera simulata, non su un iPhone 8 fisico.
- LEGGENDA (stampate di traverso), alcune Energie e alcuni Allenatore d'epoca vanno cercati a mano con *Cerca*.
- Collezione Classica del 30° e Gran Festa Collezione Classica portano il numero dell'originale: l'app chiede sempre quale delle due hai.
- Le serie più vecchie (per esempio Fossil, Neo, EX, Diamante e Perla) hanno nel catalogo solo il nome inglese.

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

Dopo ogni modifica cambia `godpack-v1` in `docs/sw.js`, altrimenti l'iPhone continua a usare la versione salvata.

## Licenze

Catalogo ricavato da TCGdex (MIT), OCR con Tesseract (Apache 2.0): testi completi in [docs/LICENZE-TERZE-PARTI.txt](docs/LICENZE-TERZE-PARTI.txt). Il repository non contiene immagini di carte né prezzi: l'app li carica da TCGdex quando la usi.

Progetto personale e non commerciale, non affiliato a Nintendo, The Pokémon Company, Cardmarket o TCGdex. Pokémon e i nomi delle carte sono marchi dei rispettivi titolari.
