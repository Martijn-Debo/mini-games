# 🫧 Bellenpret

Een bewegingsspel voor kinderen van 3 en 4 jaar. Op de tv zweven zeepbellen; de kinderen laten ze knappen
door met hun handen te zwaaien. Een camera (webcam of telefoon) ziet de bewegingen. Er is geen falen, geen
game over en geen competitie: één of twee kinderen vullen samen één voortgangsbalk. Na 24 bellen volgt een
feestje en gaat het spel naar de volgende wereld (weide → onderwater → ruimte → regenboog → jungle → opnieuw).

## Snel starten

| Wat | Hoe |
| --- | --- |
| Online (makkelijkst) | <https://martijn-debo.github.io/mini-games/games/bellenpret/> |
| Lokaal, zonder installeren | Vanuit de map van de repo: `python3 -m http.server 8000`, open <http://localhost:8000/games/bellenpret/> |
| Lokaal met Vite (https, ook voor een telefoon op je netwerk) | `cd games/bellenpret && npm install && npm run dev:lan`, open het getoonde `https://<ip>:5173/games/bellenpret/` (eenmalig de certificaatwaarschuwing accepteren) |
| Testen zonder camera | Voeg `?test` toe aan het adres, of kies in de instellingen **Muis (test)** |

Er is geen build-stap: de bestanden worden direct geserveerd. Vite is alleen een handige ontwikkelserver.
De camera werkt alleen op een "veilige" pagina: `https://…` of `http://localhost`.

## Spelen op de tv

### A. Computer met webcam aan de tv (aanbevolen, het simpelst)

1. Sluit een laptop of mini-pc met HDMI aan op de tv. Zet een webcam boven of onder het tv-scherm, gericht op de kinderen.
2. Open Bellenpret in Chrome of Edge en sta de camera toe.
3. Kies eventueel bij ⚙️ → **Camera** de juiste webcam.
4. Druk op ▶ (of Enter). Het spel gaat volledig scherm.

### B. Telefoon als camera, tv toont het spel

Handig als het tv-apparaat geen (goede) camera heeft. De telefoon herkent de bewegingen zelf en stuurt
**alleen de positie van een paar lichaamspunten** naar de tv, nooit camerabeelden.

1. Open Bellenpret op het apparaat aan de tv via het **https-adres** (GitHub Pages).
2. ⚙️ → **📱 Telefoon**. Er verschijnt een QR-code met een korte code.
3. Scan de QR-code met de telefoon (of open `…/bellenpret/camera.html` en typ de code), tik **📷 Start camera**.
4. Leg de telefoon **liggend** boven of onder de tv, camera naar de kinderen, aan de oplader.
   Met 🌙 wordt het telefoonscherm zwart (het werkt dan gewoon door).
5. Telefoon en tv moeten op **hetzelfde wifi-netwerk** zitten. Beide onthouden de code, dus de volgende keer
   is alleen de pagina openen genoeg.

### Opstelling

- Kinderen op 1,5 à 3 meter afstand, van hoofd tot heup in beeld. Twee kinderen naast elkaar.
- Goed licht van voren; geen fel raam achter de kinderen.
- Kinderen hoeven niet te lopen: het spel meet de handen ten opzichte van hun eigen lichaam, dus een halve
  armbeweging is genoeg om de rand van het scherm te halen. Met twee kinderen krijgt ieder de eigen kant
  van het scherm (met overlap in het midden).

## Instellingen voor ouders (⚙️ of toets S)

Besturing (camera / telefoon / muis), cameraselectie, QR-koppeling, gevoeligheid, spiegelen, camerabeeld,
debugweergave, belgrootte, aantal bellen, volume, muziek en volledig scherm. De instellingen worden onthouden.
🏠 rechtsboven **1 seconde ingedrukt houden** = terug naar het overzicht.

Toetsen: `S`/`Esc` instellingen · `F` volledig scherm · `D` debug · `Enter` start · `2` tweede speler (alleen testmodus).

## Het spel

- Elke hand is een grote gloeiende cirkel: speler 1 oranje met ★, speler 2 paars met ♥.
- Nieuwe spelers doen automatisch mee zodra ze in beeld komen (met een belletje en sterretjes).
- Bellen verschijnen vooral in het makkelijk bereikbare middengebied. Gemiste bellen zweven gewoon weg.
- Nieuwe soorten komen er per level geleidelijk bij:

| Bel | Herkenbaar aan | Effect | Vanaf level |
| --- | --- | --- | --- |
| Gewoon | doorzichtig, glanzend | plop + druppeltjes | 1 |
| Regenboog | felle draaiende regenboogrand | confetti + belletjesgeluid | 1 |
| Dier | een dier zit in de bel | het dier springt eruit en maakt geluid | 2 |
| Reus | groot, met ringen erin | 3× raken (krimpt en stuitert, ringen verdwijnen) | 3 |
| Tweeling | drie belletjes aan elkaar | splitst in drie losse bellen | 3 |
| Goud | goud met sterretjes | een regen van kleine belletjes | 4 |
| Samen-bel | heel groot, ★ en ♥ erin | alleen bij twee spelers; knapt als ze hem allebei aanraken (nooit verplicht) | — |

## Techniek

```
index.html          tv-scherm (canvas, startscherm, instellingen)
camera.html         telefoon als camera
js/game.js          spel: bellen, botsingen, effecten, levels, instellingen
js/tracker.js       van lichaamspunten naar stabiele handen (spelers volgen, kalibratie, smoothing)
js/pose.js          camera openen en beelden naar de worker sturen
js/pose-worker.js   MediaPipe Pose Landmarker (max. 2 personen) in een Web Worker
js/link.js          koppeling telefoon → tv (WebRTC DataChannel)
js/worlds.js        de vijf werelden
js/audio.js         geluid (Web Audio) en muziek
vendor/             MediaPipe tasks-vision 1.5.0 + pose_landmarker_lite-model, QR-code-generator
geluiden/           dierengeluiden (gekopieerd uit dieren-raden)
```

- **Bewegingsherkenning:** MediaPipe Pose Landmarker (lite-model) draait in een Web Worker met GPU (valt
  terug op CPU), zodat het tekenen op 60 fps blijft. Er gaat telkens één camerabeeld tegelijk naar de worker,
  dus er ontstaat geen wachtrij. Alles gebeurt lokaal; MediaPipe en het model staan in `vendor/` (geen CDN).
- **Kalibratie:** de schaal per speler komt uit schouderbreedte en romplengte; handposities worden relatief
  aan het schoudermidden gemeten. Gevoeligheid schaalt het bereik. Bij een verborgen pols wordt de hand
  geschat vanuit elleboog en schouder; bij kort kwijtraken blijft de hand ~0,5 s staan en vervaagt daarna.
- **Smoothing:** One Euro-filter (rustig bij stilstand, snel bij beweging) plus een korte interpolatie naar
  60 fps. Botsingen gebruiken het hele stuk tussen twee frames, zodat snelle zwaaien niet "door" een bel gaan.
- **Spelers volgen:** detecties worden gekoppeld op voorspelde positie en lichaamsgrootte, zodat kleuren
  niet wisselen als kinderen elkaar kruisen. Wie wegloopt houdt 6 seconden de eigen kleur.
- **Telefoonkoppeling:** WebRTC DataChannel (onbetrouwbaar/ongeordend, dus zo min mogelijk vertraging),
  ~30 berichten per seconde van een paar honderd bytes. Om elkaar te vinden gebruiken tv en telefoon de gratis
  openbare PeerJS-server (`0.peerjs.com`) als telefooncentrale: daar gaan alleen verbindingsgegevens doorheen,
  geen beelden of bewegingen. STUN via Google. Er is geen TURN-server, dus beide apparaten moeten elkaar
  rechtstreeks kunnen bereiken (zelfde wifi).
- **Offline:** de spelbestanden staan in de cache van de service worker. Het model (~19 MB) wordt pas bij het
  eerste cameragebruik opgehaald en daarna bewaard in een aparte cache (`LARGE` in `sw.js`).

### Haalbaarheid en browsers

| | Ondersteuning |
| --- | --- |
| Chrome / Edge (Windows, macOS, Linux, ChromeOS) | volledig; beste keus voor de tv-computer |
| Safari macOS 17+ | volledig |
| Firefox | werkt; herkenning soms op CPU (trager) |
| Android (Chrome) als camera | goed; nieuwere telefoons halen 20–30 fps |
| iPhone/iPad (Safari 17+) als camera | werkt; scherm aan houden via Wake Lock (iOS 16.4+). Oudere iOS: herkenning op CPU, trager |
| Smart-tv-browsers | wisselend (vaak oude browser zonder goede WebGL/WebRTC). Beter: laptop, mini-pc, of een Chrome-tabblad casten |

- **https is verplicht** voor de camera (behalve op `localhost`). GitHub Pages is https. Voor een telefoon op
  het lokale netwerk tijdens ontwikkelen: `npm run dev:lan` (zelfondertekend certificaat).
- **iOS:** de camera start pas na een tik (daarom de knop "Start camera"). Op een iPhone kan een webpagina niet
  volledig scherm, maar de telefoon is hier alleen camera.
- **Netwerk:** gastnetwerken en sommige zakelijke wifi blokkeren verbindingen tussen apparaten
  ("client isolation"); gebruik dan richting A (webcam) of een ander netwerk.
- **Privacy:** geen accounts, database, highscores, tracking of AI-diensten. Camerabeelden verlaten het apparaat
  met de camera nooit.

## Aanpassen

- Aantal bellen per level: `TARGET` in `js/game.js`.
- Soorten bellen: `TYPES`, `INTRO` (wanneer een soort erbij komt) en `typeWeights()` in `js/game.js`.
- Werelden: `WORLDS` in `js/worlds.js` (stilstaande achtergrond `bake`, bewegende details `draw`, belkleuren,
  muziek). Een nieuwe wereld = een nieuw object in die lijst.
- Bewegingsbereik: `R`, `top` en `bot` in `Tracker._update` (`js/tracker.js`).
- Nieuwe of gewijzigde bestanden: zet ze in `FILES` in `sw.js` en verhoog `VERSION` (bij het model: `LARGE`).
