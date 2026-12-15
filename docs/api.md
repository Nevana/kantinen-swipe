# API und Daten


| Endpunkt | Beschreibung |
|---|---|
| `GET /api/menu?date=YYYY-MM-DD&location=ffm` | Gerichte des Tages aus allen Bistros des Standorts (`ffm` Standard, `dus`, `han`) mit Preisen, Labels, Allergenen. Ein ausgefallenes Bistro landet in `errors[]`, die anderen kommen trotzdem. Ungültiges Datum (mehr als 31 Tage zurück oder 62 voraus) oder Standort: 400. Alle Bistros ausgefallen: 502. Cache 10 min. |
| `GET /api/image/:restaurantId/:detailId` | Gerichtsbild, nur für Bistros der Whitelist (sonst 400) und nur für Gerichte aus dem Menü (sonst 404). Cache 24 h. |
| alles andere | statische Dateien aus `public/` |

Alle Antworten tragen Sicherheits-Header aus `headers.js` (statisch als `dist/_headers`). Der Server-Cache ist auf 500 Einträge begrenzt.

## Neuen Standort ergänzen

1. Restaurant-ID über `GET <API-Basis>/Restaurant/v1/restaurants` (Basis wie in `server.js`).
2. Screen-ID: `GET /DigitalSignage/v1/screen/<n>/article?restaurantId=<id>&date=…` für `n` durchprobieren, der Screen mit allen Tagesgerichten ist der richtige. Er hängt nicht an `restaurantId`.
3. Eintrag in `locations.js`, Name in `LOCATIONS` (`public/app.js`), Ort in `NEARBY_ORTE` (`public/nearby.js`). Steht in `name` nur ein Slot-Name, `dishFromDescription: true` setzen und Slot-Stichwörter in `CATEGORY_RULES` ergänzen.

## Aufbereitung der Upstream-Daten

- Verworfen: Einträge ohne `articleDetail`, mit `isPageBreak` oder `isRefund` (Pfand).
- Name ist `articleDetail.name` ohne wiederholte Beschreibung. In Düsseldorf und Hannover ist `name` nur der Kassen-Slot, das Gericht steht in `guestDescription` (`dishFromDescription` in `locations.js`).
- Preise (intern/extern) kommen pro Bistro und Tag von `POST /Articles/v1/price`. Die Stufe für extern ist je Standort verschieden (`priceExternLevel` in `locations.js`, IDs unter `GET /Configuration/v1/priceLevels?restaurantId=…`).
- **Ruhetage:** Dauerartikel (Salatbar, Obstsalat, Pommes; Gültigkeit > 14 Tage) liefert die API an jedem Tag. Hat ein Bistro nur solche, gilt es als geschlossen.

