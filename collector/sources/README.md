# Källmoduler

Varje fil här är en källa. En modul exporterar:

```js
export default {
  id: 'kortnamn',            // unikt, används i databasen
  name: 'Visningsnamn',
  intervalMinutes: 15,       // hur ofta källan får hämtas
  async fetch() { return [/* annonser */]; },
};
```

`fetch()` returnerar en lista med annonser i detta format (fält som saknas = `null`):

| Fält | Beskrivning |
|---|---|
| `sourceId` | Källans eget id för annonsen |
| `url` | Länk till originalannonsen |
| `title` | Rubrik |
| `address`, `area`, `city` | Gatuadress, område/stadsdel, ort |
| `lat`, `lng` | Koordinater om källan har dem (annars geokodas adressen) |
| `kind` | `hyresratt`, `student` eller `bostadsratt` |
| `rent` | Hyra (kr/mån) för hyresrätter |
| `fee` | Månadsavgift för bostadsrätter |
| `price` | Utgångspris för bostadsrätter |
| `sqm`, `rooms` | Storlek och antal rum |
| `moveIn` | Inflyttning (ÅÅÅÅ-MM-DD eller text) |
| `howToApply` | Hur man söker, t.ex. `Kö: Stångåstaden (köpoäng)` |
| `typeText`, `description` | Används av filtret som tar bort rum, korridor, p-platser m.m. |
| `extra` | Kort extrainfo, t.ex. antal intresseanmälningar |

Om källan blockerar oss ska modulen kasta `BlockedError` (det gör `request()` i
`lib/http.js` automatiskt vid 403/429 och spärrsidor). Då pausas källan
automatiskt och syns som blockerad i statusvyn.

För att lägga till en källa: skapa en fil här och lägg till den i `index.js`.
För att stänga av en: ta bort den ur `index.js`.
