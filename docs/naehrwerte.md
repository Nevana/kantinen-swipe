# Kategorien, Ernährung und Nährwerte

## Kategorien

Jedes Gericht hat `category` (Hauptgericht, Suppe, Salat, Beilage, Dessert, Snack, Getränk). Sie wird aus dem Kassen-Slot abgeleitet (`CATEGORY_RULES` in `server.js`, z. B. „Pasta 1 BR / F“ → Hauptgericht, „Tagessuppe“ → Suppe, in Düsseldorf „Kochstudio“/„Manufaktur“/„Klassiker“, in Hannover „Veggie / H“, „Global / H“, „Aktion / H“ → Hauptgericht). Passt keine Regel, entscheidet die Artikelliste (64 → Hauptgericht, 68 → Beilage).

## Ernährungsform

`diet.js` ordnet jedes Gericht als `vegan`, `vegetarisch`, `fisch` oder `fleisch` ein, in dieser Reihenfolge: Label der Kantine, „vegan/veggie/vegetarisch“ im Namen, Fleisch-Stichwort (`MEAT`), Fisch-Stichwort (`FISH`) oder Allergen Fisch/Krebstiere/Weichtiere, sonst „vermutlich vegetarisch“ (`dietGuess: true`, grauer Hinweis). Fehler behebst du mit einem Stichwort in `MEAT` oder `FISH`.

## Nährwerte (Schätzung)

Die API liefert keine Nährwerte. `kcal.js` schätzt **Kalorien, Protein und Fett** per Baukasten: `TERMS` ordnet Begriffen in Name und Beschreibung eine Rolle (Gericht, Hauptkomponente, Sättigungsbeilage, Gemüse, Extra, Süßes, Suppe, Getränk) und je Portion kcal, Protein und Fett zu.

- Hauptgericht = fertiges Gericht + 40 % der Hauptkomponente, oder Hauptkomponente + Beilage, dazu Extras und Gemüse. Es liegt bei 400–1400 kcal, 10–80 g Protein und 5–90 g Fett. Die Werte sind gerundet, das Fett liefert nie mehr Energie als die kcal.
- Passt kein Begriff, ist der Wert `null` (ebenso für Salatbar und Salat nach Gewicht). Es gibt keine Schätzung nach Preis.
- „klein“ im Namen zählt 60 %, „(Groß)“ bei Suppe ×1,6.
- **Grobe Richtwerte (±30 %), keine Herstellerangaben.** Falsche Werte behebst du in `TERMS`, die Reihenfolge der Liste spielt keine Rolle.
- Felder im Menü-JSON: `kcal`, `protein`, `fat` (je `number | null`).

## KI-Nährwerte (optional, OpenRouter)

`llm-nutrition.js` lässt ein Free-Modell von OpenRouter schätzen. Das läuft nur im Build, nie pro Besucher, und der Dev-Server nutzt es nicht.

- **Ergänzen:** Gerichte ohne Baukasten-Wert werden gebündelt gefragt (höchstens 40 je Anfrage, 2 Anfragen je Lauf). Ergebnisse stehen in `.cache/nutrition.json` (im Workflow per `actions/cache`, Ort über `NUTRITION_CACHE`), jedes Gericht wird nur einmal gefragt. Zahlen werden geprüft (kcal 30–2000, Protein/Fett ≤ 150 g). Fehler stoppen den Build nicht.
- **Gegenprobe:** Die KI schätzt auch Gerichte, die der Baukasten kennt (höchstens 4 Anfragen je Lauf, aus mit `KI_VERGLEICH=0`). Der Build-Log zeigt mediane Abweichung und die größten Ausreißer, damit sich `TERMS` gezielt verbessern lässt.
- **KI gewinnt bei starker Abweichung:** Weicht sie bei den kcal um mehr als `KI_SCHWELLE` Prozent ab (Standard 10, `aus` schaltet ab), gelten ihre Werte, das Gericht trägt `nutritionSource: "ki"` und den „KI“-Chip, die Detailansicht erklärt ihn.
- **Einrichten:** GitHub-Secret `OPENROUTER_API_KEY` und Variable `OPENROUTER_MODEL` (Modelle mit `:free`, mehrere kommagetrennt als Fallback bei Drosselung). Fehlt eines, läuft alles ohne KI. Lokal: `OPENROUTER_API_KEY=… OPENROUTER_MODEL=… node build-static.js`.

