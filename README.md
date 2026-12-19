# Bostadsradarn

En privat sida för dig och några vänner: lediga lägenheter i Linköping på en karta. Du väljer en
punkt och en radie, filtrerar på kostnad, storlek, rum och typ, och kan få mejl när nya lägenheter
dyker upp. Varje annons visar tydligt **hur man söker den** (vilken kö, först till kvarn, lottning,
andrahand eller till salu).

Allt körs på gratisnivåer:

| Del | Tjänst | Gratisgräns (dec 2026) | Vår förbrukning |
|---|---|---|---|
| Webbsida + API | Cloudflare Workers | 100 000 anrop/dygn | några hundra |
| Databas | Cloudflare D1 | 5 milj. lästa och 100 000 skrivna rader/dygn, 5 GB | under 200 000 lästa, några hundra skrivna |
| Insamling + notiser var 15:e min | GitHub Actions (publikt repo) | obegränsat för publika repon | ca 1–4 min per körning |
| Mejl | Brevo | 300 mejl/dygn | några få |
| Karta | Leaflet + OpenStreetMap | fri användning med attribution | – |
| Geokodning | Nominatim (OSM) | max 1 anrop/s, cache krävs | bara nya adresser |

Varför ett **publikt** GitHub-repo? Privata repon får 2 000 Actions-minuter i månaden, och det räcker
bara till ungefär en körning i timmen. I repot ligger bara kod. Mejladresser, bevakningar och nycklar
ligger i Cloudflare och i GitHub Secrets och syns aldrig publikt.

## Så fungerar det

```
GitHub Actions (var 15:e min)
  collector/run.js     hämtar källorna → filtrerar bort rum/korridor/p-platser → geokodar → skickar till API:t
  collector/notify.js  hämtar bevakningar + nya matchande annonser → mejlar via Brevo
        │
        ▼
Cloudflare Worker (worker/index.js) + D1-databas (schema.sql)
  /api/listings  /api/status  /api/watch  /bekrafta  /avregistrera
        │
        ▼
Kartsidan (public/)  index.html · app.js · style.css · status.html
```

## Driftsättning steg för steg

Du behöver: [Node.js](https://nodejs.org) 20 eller senare, ett GitHub-konto, ett
Cloudflare-konto och ett Brevo-konto (alla gratis).

### 1. Lägg koden på GitHub

1. Skapa ett nytt **publikt** repo på GitHub, till exempel `bostadsradarn`.
2. I den här mappen:
   ```bash
   git add . && git commit -m "Första versionen"
   git branch -M main
   git remote add origin https://github.com/DITT-NAMN/bostadsradarn.git
   git push -u origin main
   ```

### 2. Cloudflare: databas och webbsida

```bash
npm install
npx wrangler login
npx wrangler d1 create bevakning
```

Kommandot skriver ut ett `database_id`. Klistra in det i `wrangler.toml` på raden `database_id = …`.

Skapa tabellerna och publicera:

```bash
npm run db:init:remote
npm run deploy
```

`deploy` skriver ut adressen till sidan, till exempel `https://lagenhetsbevakning.DITT-NAMN.workers.dev`.
Skriv in den som `SITE_URL` i `wrangler.toml` (den används i länkarna i mejlen) och kör `npm run deploy` igen.

### 3. Hemlig nyckel för insamlingen

Insamlingen och API:t delar på en hemlig nyckel. Skapa en slumpmässig:

```bash
openssl rand -hex 24
```

Spara den i Cloudflare (klistra in nyckeln när du blir tillfrågad):

```bash
npx wrangler secret put INGEST_TOKEN
```

### 4. Brevo: mejlutskick

1. Skapa ett konto på [brevo.com](https://www.brevo.com) (gratisplanen: 300 mejl per dygn).
2. Verifiera en avsändaradress under **Senders, Domains & Dedicated IPs → Senders**. Det kan vara
   din vanliga mejladress. Med en egen domän (verifierad under **Domains**) hamnar mejlen mer
   sällan i skräpposten. Med en Gmail-adress som avsändare kan de ibland hamna där, så be
   vännerna markera första mejlet som "inte skräppost".
3. Skapa en API-nyckel under **SMTP & API → API Keys**.
4. Lägg in nyckeln och avsändaradressen i Cloudflare (för bekräftelsemejlen):
   ```bash
   npx wrangler secret put BREVO_API_KEY
   npx wrangler secret put MAIL_FROM
   ```

### 5. GitHub: schemalagd insamling

I repot på GitHub: **Settings → Secrets and variables → Actions → New repository secret**. Lägg in:

| Namn | Värde |
|---|---|
| `SITE_URL` | sidans adress från steg 2, utan `/` på slutet |
| `INGEST_TOKEN` | samma nyckel som i steg 3 |
| `BREVO_API_KEY` | API-nyckeln från Brevo |
| `MAIL_FROM` | den verifierade avsändaradressen |
| `CONTACT_EMAIL` | (valfritt men rekommenderat) en kontaktadress som skickas med i User-Agent till sajterna och Nominatim |

Gå sedan till **Actions → Insamling → Run workflow** för att köra första insamlingen direkt.
Därefter körs den automatiskt ungefär var 15:e minut. Öppna sidan och kontrollera att lägenheterna
syns, och titta på `/status.html`.

## Köra lokalt

```bash
npm install
cp .dev.vars.example .dev.vars          # och skriv in en egen INGEST_TOKEN
npm run db:init:local
npm run dev                             # sidan på http://localhost:8787
```

I en annan terminal:

```bash
set -a; . ./.dev.vars; set +a
FORCE=1 npm run collect                 # hämtar alla källor nu
node collector/notify.js                # testläge: mejlen skrivs ut i terminalen
```

Utan `BREVO_API_KEY` skickas inga riktiga mejl, utan de skrivs ut i terminalen (även
bekräftelsemejlet, i `npm run dev`-fönstret). Användbara variabler: `ONLY=homeq` kör en enda källa,
och `FORCE=1` struntar i intervall och pauser.

## Källor

| Källa | Hur | Etikett |
|---|---|---|
| Stångåstaden | JSON från sidans egen "Sök ledigt"-widget (marknad.stangastaden.se) | Kö: Stångåstaden (köpoäng) |
| Studentbostäder i Linköping | samma plattform som Stångåstaden | Kö: Studentbostäder (köpoäng) |
| HomeQ | sidans eget sök-API, en sökning per urvalsmetod. Täcker bl.a. Willhem, Centria, Boet, Enkla Hem, HSB och ett 20-tal andra värdar; hyresvärdens namn visas på kortet | Kö: HomeQ (köpoäng) / först till kvarn / lottning |
| Victoriahem | samma sökning som sidan "Ledigt just nu" gör, filtrerad på Linköping | Intresseanmälan (ingen kö) |
| Heimstaden | annonsdata som ligger inbäddad i söksidan (hämtas en gång i timmen, sidan är stor) | Kö: Heimstaden (registreringsdatum) |
| Lundbergs Fastigheter | annonsdata inbäddad i sidan "Lediga lägenheter" | Intresseanmälan (ingen kö) |
| Balder | listsidan för Linköping | Kö: Balder (bostadskö) |
| Länsförsäkringar Östgöta Fastigheter | "Mina sidor"-listan (Vitec Arena) | Intresseanmälan |
| Mannersons Fastigheter | samma plattform; bara annonser i Linköping tas med | Intresseanmälan |
| Samtrygg | sajtens sitemap (som robots.txt pekar ut) + en annonssida per ny annons, högst 15 per körning | Andrahand via Samtrygg |
| Bjurfors (mäklare) | listsidan för lägenheter till salu i Linköping + en annonssida per ny annons (för avgiften), högst 12 per körning | Till salu (mäklare: Bjurfors) |
| Qasa | publika söksidan | Andrahand via Qasa. **Blockerar** med en bot-kontroll, så modulen stängs av automatiskt. Sidan har i stället en länk "Sök andrahand på Qasa" |

**Undersökta men inte med:**

- **Hemnet och Booli** svarar med Cloudflares bot-kontroll ("Just a moment…"). Vi tar oss inte förbi den, så
  bostadsrätter kommer i dag bara från Bjurfors. Fler mäklare (t.ex. Notar, Länsförsäkringar
  Fastighetsförmedling) kan läggas till som egna moduler på samma sätt.
- **Sveafastigheter** visar en spärrsida ("Utmaning", HTTP 403). Deras lägenheter som ligger på HomeQ kommer med ändå.
- **Willhem** behövs inte som egen källa: alla deras annonser ligger på HomeQ.
- **Pionero** publicerar inga lediga lägenheter, bara ett formulär för intresseanmälan.
- **Bostad Direkt** har nästan bara Stockholm, Göteborg och Malmö.
- **Stubor** finns i Växjö, inte Linköping.
- **Facebook Marketplace** är medvetet bortvalt.

Färgerna på kartan: röd = kö, grön = utan kö (först till kvarn eller intresseanmälan), blå = lottning,
orange = andrahand, grå = till salu.

**Lägga till en källa** (t.ex. en till mäklare): skapa en fil i `collector/sources/` som exporterar
`id`, `name`, `intervalMinutes` och `fetch()`, och lägg till den i `collector/sources/index.js`.
Formatet står i `collector/sources/README.md`. Prova den lokalt med `ONLY=<id> FORCE=1 npm run collect`.

**Skonsamhet:** en ärlig User-Agent, minst 3 sekunder mellan anrop, och robots.txt respekteras.
Varje källa har ett eget intervall: Stångåstaden, Studentbostäder och HomeQ var 15:e minut, Heimstaden
och Bjurfors en gång i timmen, övriga var 30:e minut. Källor som behöver läsa en sida per annons
(Samtrygg, Bjurfors) hämtar bara annonser de inte sett förut, och bara ett fåtal per körning. Vid blockering (HTTP 403/429 eller spärrsida) pausas källan
ett dygn och stängs av efter tre blockeringar i rad. Vi försöker aldrig ta oss förbi en spärr.

**Slå på en avstängd källa igen:**

```bash
npx wrangler d1 execute bevakning --remote --command "UPDATE sources SET disabled=0, blocked_runs=0, paused_until=NULL WHERE id='qasa'"
```

**Stänga av en källa permanent:** ta bort den ur `collector/sources/index.js`.

## Vad räknas som lägenhet?

`collector/lib/filter.js` tar bort korridorsrum, rum i delad bostad, inneboende, kollektiv/co-living,
parkeringsplatser, förråd och lokaler. Den använder både typfältet och nyckelord i rubrik och
beskrivning. Allt som filtreras bort, med orsak, syns under **Källor och status** (`/status.html`)
i 30 dagar, så att du kan kontrollera att inget hamnat där av misstag.

## Mejlnotiser

- En bevakning per mejladress = mittpunkt + radie + filter. En ny bevakning ersätter den gamla.
- Bevakningen startar först när mottagaren klickat på länken i bekräftelsemejlet. Lägenheter som redan
  ligger ute när man bekräftar räknas som sedda, så man får bara nya.
- "Ett mejl per ny lägenhet": upp till 3 nya i samma körning blir ett mejl var, fler blir ett samlat mejl.
  Högst 40 lägenheter per person och dygn (skydd mot mejlstorm).
- "Daglig sammanfattning": ett mejl strax efter kl. 07 med allt nytt sedan förra.
- Varje mejl har en avregistreringslänk. Avregistrering raderar mejladressen och historiken.
- Samma lägenhet skickas aldrig två gånger till samma person, inte heller om den finns hos flera källor.

## Data som sparas

Bara det som behövs: insamlade annonser, källstatus, cache för geokodning, namn på hyresvärdar,
och för varje bevakning mejladress, kriterier och vilka annonser som skickats. Inga konton, inga inloggningar. Allt om en
person raderas när hen avregistrerar sig.

## Användningsvillkor att känna till

- **Nominatim** (geokodning): följ [användningsreglerna](https://operations.osmfoundation.org/policies/nominatim/).
  Högst ett anrop per sekund, identifierande User-Agent och cachning, vilket koden gör. Sätt gärna
  `CONTACT_EMAIL`. Vid större användning ska man byta till en egen eller betald geokodare.
- **OpenStreetMap-kartan**: attributionen nere till höger måste vara kvar.
- Källornas sidor ändras ibland. Då slutar en modul fungera och syns som "Fel senast" i statusvyn.

## Om något inte fungerar

| Det här händer | Gör så här |
|---|---|
| En källa står som "Fel senast" | Sajten har troligen ändrat sin sida. Kör `ONLY=<id> FORCE=1 npm run collect` lokalt och se felet; modulen behöver justeras. |
| En källa står som "Blockerad" eller "Avstängd" | Sajten spärrar automatiska besök. Låt den vara, eller fråga sajten om lov och slå sedan på den igen (se ovan). |
| Inga mejl kommer | Kolla skräpposten, att avsändaren är verifierad i Brevo och att `BREVO_API_KEY` och `MAIL_FROM` finns både i Cloudflare och GitHub. Loggen för **Actions → Insamling** visar vad som skickats. |
| Länkarna i mejlen går till fel adress | `SITE_URL` i `wrangler.toml` och i GitHub Secrets måste vara sidans riktiga adress. |
| Actions-körningarna har stannat | GitHub pausar schemalagda körningar i repon utan aktivitet i 60 dagar. Arbetsflödet gör en tom commit var 50:e dag för att undvika det, men du kan alltid starta om under **Actions**. |
