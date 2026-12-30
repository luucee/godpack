# Godpack

App web installabile per iPhone 8 (iOS 16) che scansiona carte Pokémon italiane, tiene l'inventario e segue i prezzi Cardmarket.

## Metterla sull'iPhone

Serve un indirizzo `https://` (la fotocamera di Safari non funziona altrimenti). Con GitHub Pages: **Settings › Pages › Deploy from a branch**, ramo `main`, cartella `/docs`. Poi sull'iPhone:

1. apri l'indirizzo in Safari;
2. tocca Condividi, poi **Aggiungi alla schermata Home**;
3. apri l'app dall'icona e consenti la fotocamera.

Usa sempre l'icona: i dati di Safari e quelli dell'app installata sono separati.

## Come funziona

- **Singola**: la fotocamera riconosce di continuo, comunque sia girata la carta. Quando la cornice diventa verde la carta è già in collezione e compare nella striscia in basso; «Annulla» la toglie. La stessa carta lasciata lì non viene contata due volte: per i doppioni c'è «Un'altra copia».
- **Multipla**: più carte insieme su un tavolo o in un raccoglitore, dal vivo o da una foto. Nessuno schema: trova da sola quante sono e dove sono, anche storte, di lato o capovolte. Non devono coprirsi.
- **Da riconoscere meglio**: le carte in dubbio non si perdono. Foto e possibili carte aspettano qui, con un avviso in cima alla Collezione. «Scatta» forza un esito quando il riconoscimento automatico non parte.
- **Conferme rapide**: le carte in dubbio una dopo l'altra, la tua foto accanto al catalogo. Scorri a destra se è lei, a sinistra per lasciarla a dopo; le alternative sono sotto e l'ultima scelta si annulla.
- **Che carta è?**: inquadri una carta e si apre la scheda completa, senza aggiungerla: in evidenza se ce l'hai (quante copie e quali) o se ti manca, poi prezzo, testo, classi, Pokémon, illustratore ed espansione. Da lì la aggiungi alla collezione o ai desideri. La stessa scheda si apre dalla ricerca, dai set e dalle tue carte.
- **Classi**: 41 gruppi che attraversano le espansioni, come cromatiche, dorate, arcobaleno, arte alternativa, Lucenti, Teracristal, Pokémon degli Allenatori e forme regionali. Una carta può averne più d'una. Filtrano la collezione e hanno una pagina con quante ne hai e quali ti mancano (*Set › Classi*; sul computer, *Classi*).
- **Questa pila**: condizione, lingua e versione con cui entrano le prossime carte. La versione scelta vale finché l'app resta aperta.
- **Riepilogo**: tocca il conteggio nella striscia, o la riga in cima alla Collezione, per vedere carte nuove, doppioni, valore, set avanzati, versioni da scegliere e foto da rifare perché sfocate o con un riflesso.
- **Riconoscimento**: ogni carta del catalogo ha un'impronta di 128 byte del disegno (`docs/data/art.bin`). L'impronta trova la carta; nome e numero, letti con Tesseract, decidono fra quelle che si somigliano. Tutto sul telefono.
- **Affidabilità**: una percentuale ricavata da quattro indizi (disegno, distacco dalla seconda, numero, nome). Pesi e soglia, che parte dal 95%, si adattano a conferme e correzioni.
- **La tua foto**: ritagliata sull'immagine del catalogo e uniformata nella luce, si vede nella scheda della carta. Le icone usano sempre l'immagine del catalogo.
- **Rimuovere**: scorri una carta verso sinistra. Per qualche secondo puoi annullare.
- **Prezzi**: guida prezzi giornaliera di Cardmarket, ripubblicata dall'API gratuita TCGdex. L'API ufficiale di Cardmarket non è aperta ai privati, ma la [guida prezzi](https://www.cardmarket.com/en/Pokemon/Data/Price-Guide) è pubblica e Cardmarket ne consente l'uso in siti e app (risposta dell'assistenza, dicembre 2026) a due condizioni: dire sempre agli utenti che i prezzi sono di Cardmarket e usare solo i [loghi ufficiali](https://help.cardmarket.com/en/Downloads). Godpack non usa loghi di Cardmarket.
- **Dati**: collezione e foto (circa 0,25 MB a carta) restano nel telefono (IndexedDB), a meno che tu scelga di sincronizzarle. La copia di sicurezza, con o senza foto, si fa da *Altro*.

## Dal computer

Lo stesso indirizzo, aperto da un computer, mostra il sito di consultazione: valore nel tempo, carte in griglia o tabella, espansioni con le mancanti e la loro storia, Pokédex, illustratori e una scheda per ogni carta. È in sola lettura. In alto a destra c'è la versione: dice da sola se è l'ultima e, quando ne esce una nuova, diventa «Aggiorna».

1. Sull'iPhone: *Altro › Consulta dal PC › Collega un repository*. Serve un repository GitHub, meglio **privato**, e un token che possa scriverci (Contents: *Read and write*). Da lì in poi l'app invia da sola le novità quando la apri o aggiungi carte.
2. Sul computer: scrivi lo stesso repository e, se è privato, un token di sola lettura. Puoi configurarne più di uno.

I token restano nel telefono e nel browser e vengono inviati solo a GitHub. Un repository pubblico si apre senza token, anche con `pc/?repo=nome/repository`, ma lo vedono tutti. Senza collegamento la collezione non esce dal telefono.

La storia delle espansioni è ricavata dal catalogo (date, carte segrete, prime apparizioni, illustratori). Descrizioni e disegni ufficiali dei Pokémon arrivano da PokeAPI.

Il sito è anche un'enciclopedia: schede di 61 illustratori con carriera e colori, stanze d'arte (Van Gogh, ukiyo-e, argilla, uncinetto…), carte che unite formano un solo quadro, racconti che proseguono da una carta all'altra, serie ed espansioni. I testi sono scritti per Godpack a partire da Bulbapedia, citata in ogni pagina. Tavolozze, «Stessi colori» e percorsi per colore sono invece calcolati dalle immagini: sono accostamenti del sito, non classificazioni ufficiali.

## Limiti

Del catalogo TCGdex (21.437 carte):

- 912 carte non hanno un'immagine utilizzabile: si riconoscono solo da nome e numero, finché non confermi una tua foto, che da quel momento fa da riferimento.
- 6.728 sono presenti solo in inglese: molte non sono mai uscite in italiano, per altre manca la traduzione.
- 796 non sono collegate a Cardmarket e restano senza prezzo; in 10.742 versioni diverse (normale, reverse) condividono la stessa scheda prodotto.
- La guida prezzi non distingue lingua e condizione. Per una carta di pregio imposta «Il tuo prezzo».

Del metodo:

- Le classi vengono dai dati di TCGdex e dagli elenchi di Bulbapedia, incrociati da `tools/build_classes.py`. Una stampa cromatica che Bulbapedia non descrive come tale sfugge; per due ristampe del 30° (M Gardevoir-EX e Buzzwole-GX) non è chiaro se lo siano e non sono segnate.
- Collezione Classica del 30° e Gran Festa Collezione Classica portano il numero dell'originale: l'app chiede sempre quale delle due hai.
- Con lo stesso disegno in più espansioni serve leggere il numero: in una pagina da nove è spesso troppo piccolo, quindi chiede conferma.
- Lo storico dei prezzi cresce di un punto per ogni giorno in cui apri l'app: iOS non aggiorna le app web in background.

Come migliorarlo: segnalare a [TCGdex](https://github.com/tcgdex/cards-database/issues) immagini e dati mancanti, oppure aggiungere una seconda fonte di immagini per le 912 carte.

## Prove

Tutte su immagini di carte rese storte, sfocate e con riflessi, con una fotocamera simulata. **Non è stato provato su un iPhone 8 fisico.**

| Prova | Risultato |
|---|---|
| Carta singola da foto | 170 su 174 riconosciute con certezza, nessuna sbagliata |
| Dal vivo, tenuta in mano: tremolio, riflessi, poca luce, bustina, lontana, inclinata, girata; processore 3 volte più lento | 58 su 60 entrate da sole, di solito entro 1 s; le altre 2 fra le dubbie, nessuna sbagliata |
| Da 1 a 12 carte sparse e girate a caso, cinque sfondi | 303 su 303 trovate, 297 giuste; 273 entrate da sole, nessuna sbagliata |
| Pagine 3 × 3 su tavolo, nel raccoglitore, da libreria | 136 su 136 trovate, 132 giuste; 119 entrate da sole, nessuna sbagliata |
| Carte mai viste durante la taratura, solo disegno | 96,9% al primo posto; sopra il 95% di affidabilità ne è giusto il 99,2% |

## Sviluppo

```bash
npm start   # http://localhost:8080
npm test
```

### Catalogo automatico

`.github/workflows/catalogo.yml` controlla TCGdex il martedì e il venerdì. Se ci sono carte nuove, nomi italiani o immagini in più, `tools/aggiorna.py` aggiorna catalogo, impronte, colori, illustratori e classi, alza la versione, esegue i test e pubblica; le sole correzioni escono una volta al mese. Le carte tolte da TCGdex restano nel catalogo. Se qualcosa non torna non pubblica nulla e GitHub avvisa per email. Si avvia anche a mano da *Actions › Catalogo › Run workflow*.

Restano a mano: i testi dell'enciclopedia sulle espansioni nuove, i titoli giapponesi e le classi ricavate da Bulbapedia (cromatiche fuori dalle rarità dedicate, Teracristal). Le ristampe con il numero dell'originale vanno aggiunte a `REPRINT_SETS` in `tools/build_catalog.py`.

Per rifare tutto da zero:

```bash
git clone --depth 1 https://github.com/tcgdex/cards-database.git /tmp/cards-database
python3 -I tools/build_catalog.py /tmp/cards-database
python3 -I tools/build_extra.py /tmp/cards-database   # illustratori e Pokédex per il sito: sempre insieme al catalogo
python3 -I tools/build_classes.py /tmp/cards-database /tmp/pagine   # classi trasversali: anche queste sempre insieme al catalogo
```

Poi ricalcola le impronte dalle miniature TCGdex, una per carta con nome `<id>.webp` (servono numpy e Pillow):

```bash
python3 -I tools/build_art.py docs/data/catalog.json <cartella-miniature> docs/data/art.bin
```

**Aggiornamenti**: il numero in alto nella Collezione, o *Altro › Controlla aggiornamenti*, installa subito l'ultima versione.

Dopo ogni modifica alza la versione in `docs/js/version.js` e in `docs/sw.js`: `npm test` controlla che coincidano.

### Dati dell'enciclopedia

```bash
python3 -I tools/build_museum.py docs/data docs/data/museo.json
python3 -I tools/build_colors.py docs/data/catalog.json <cartella delle miniature> docs/data/colori.bin
```

I testi stanno in `docs/pc/arte.js`, `docs/pc/espansioni.js` e `tools/storie.txt`. Dopo aver aggiornato il catalogo vanno rigenerati entrambi i file: `colori.bin` segue l'ordine delle carte.

## Licenze

| Che cosa | Licenza |
|---|---|
| Codice di Godpack | [MIT](LICENSE) |
| Testi dell'enciclopedia e raggruppamenti di carte: `docs/data/museo.json`, `docs/data/classi.json`, `docs/pc/arte.js`, `docs/pc/espansioni.js`, `tools/storie.txt`, `tools/classi_a_mano.txt`, `tools/pagine_espansioni.txt` | [CC BY-NC-SA 2.5](https://creativecommons.org/licenses/by-nc-sa/2.5/deed.it), da Bulbapedia: attribuzione, uso non commerciale, stessa licenza |
| Catalogo da TCGdex (MIT), dati dei Pokémon da PokeAPI (BSD-3-Clause), OCR con Tesseract (Apache 2.0) | ciascuno la propria: testi in [docs/LICENZE-TERZE-PARTI.txt](docs/LICENZE-TERZE-PARTI.txt) |

**Non sono coperti da queste licenze** immagini e testi delle carte, disegni e descrizioni del Pokédex, nomi e marchi Pokémon, prezzi di Cardmarket (vedi le condizioni sotto *Prezzi*). Immagini, prezzi, testi delle carte e descrizioni non sono nel repository. I prezzi arrivano da TCGdex quando usi l'app; immagini, loghi, testi e descrizioni sono **spenti all'inizio** e si caricano da TCGdex e PokeAPI, archivi non ufficiali, solo se chi usa l'app li attiva (*Altro › Immagini e testi ufficiali*, sul PC in fondo alla pagina). Spegnendoli si cancellano le copie salvate. Il passaggio è uno solo: `docs/js/media.js`. Godpack non ne concede alcun diritto; chi ripubblica o modifica l'app ne risponde in proprio.

Progetto amatoriale, gratuito e non ufficiale, non affiliato a Nintendo, The Pokémon Company, Cardmarket, TCGdex, PokeAPI o Bulbapedia. Pokémon e i nomi delle carte sono marchi dei rispettivi titolari.
