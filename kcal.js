// Grobe Schätzung von Kalorien, Protein und Fett per Baukasten.
// Die Upstream-API liefert keine Nährwerte (nutrientValues ist leer). Statt eines einzigen Stichworts zählt hier
// jeder Bestandteil: Name und Beschreibung werden gegen eine lange Begriffsliste geprüft, jeder Treffer hat eine Rolle
// und Werte (kcal, Gramm Protein, Gramm Fett) für eine typische Kantinenportion. Genauigkeit etwa ±30 %.
// estimateKcal, estimateProtein und estimateFat rechnen mit denselben Schritten, nur mit der jeweils anderen Spalte.
//
// Rollen:
//   gericht   fertiges Gericht samt Sättigungsbeilage (Pizza, Lasagne, Bowl, Curry mit Reis …)
//   kern      Hauptkomponente ohne Beilage (Schnitzel, Hähnchenbrust, Falafel, Tofu …)
//   beilage   Sättigungsbeilage, Wert = Beilagenportion (Pommes, Reis, Püree, Nudeln …)
//   gemüse    Gemüse und Salat als Beilage
//   extra     Zubereitung, Soße, Käse, Speck …; je Gruppe zählt nur der höchste Treffer
//   süß       Dessert, Kuchen, Joghurt …
//   suppe     Suppe, Brühe
//   getränk   Smoothie, Limonade …
//   keins     nicht schätzbar (Salatbar nach Gewicht)
//
// Rechnung für ein Hauptgericht (Kategorie aus server.js, sonst geraten):
//   gericht + 40 % des Kerns (Fleisch auf der Pizza) | sonst kern + beilage | sonst 2 × beilage (Pasta, Rösti als Hauptgericht)
//   | sonst 1,5 × süß (Apfelstrudel) | sonst Gemüseteller; dazu die Extras (beim fertigen Gericht nur halb)
//   und 50 kcal, wenn Gemüse als Beilage dabei ist. Ein Hauptgericht liegt zwischen 400 und 1400 kcal.
// Suppe, Dessert, Beilage, Getränk und Salat haben eigene, kleinere Rechnungen (siehe unten).
// Passt kein Begriff, gibt es keine Zahl (null): die Seite zeigt dann „Nährwerte unbekannt“.
//
// Neue oder falsch geschätzte Gerichte: Begriff in TERMS ergänzen oder seinen Wert anpassen. Die Reihenfolge spielt
// keine Rolle, innerhalb einer Rolle zählt der höchste Treffer.

const G = 'gericht', K = 'kern', B = 'beilage', V = 'gemüse', X = 'extra', D = 'süß', S = 'suppe', T = 'getränk', N = 'keins';

// Nach Gewicht verkauft: bewusst keine Schätzung, auch nicht per KI (siehe llm-nutrition.js).
export const NOT_ESTIMABLE = /salatbar|pro (1 )?kg/;

// [Begriff (RegExp auf Kleinbuchstaben), Rolle, kcal, Gramm Protein, Gramm Fett, Gruppe bzw. Merkmal]
// Merkmale bei gericht: 'käse' = Käse schon eingerechnet (Pizza, Auflauf), 'teller' = Beilagenteller,
// 'topping' = Müsli/Granola, das im Dessert als Topping zählt.
export const TERMS = [
  // nicht schätzbar
  [NOT_ESTIMABLE, N, null, null, null],

  // Getränke
  [/smoothie/, T, 180, 4, 1],
  [/limonade|schorle|eistee|saft\b/, T, 110, 0, 0],
  [/lassi/, T, 200, 8, 6],
  [/kakao|latte|cappuccino/, T, 150, 8, 6],

  // Suppen (kleine Portion; Ramen & Co. sind Gerichte)
  [/brühe|bouillon|consommé|consomme|klare/, S, 50, 3, 2],
  [/suppe|cremesuppe|kaltschale/, S, 120, 4, 5],

  // Fertige Gerichte mit Sättigungsbeilage
  [/pizza/, G, 850, 32, 35, 'käse'],
  [/calzone/, G, 900, 38, 40, 'käse'],
  [/flammkuchen/, G, 750, 25, 35, 'käse'],
  [/lasagne/, G, 650, 28, 33, 'käse'],
  [/moussaka/, G, 650, 30, 35, 'käse'],
  [/al forno|auflauf/, G, 650, 28, 28, 'käse'],
  [/gratin/, G, 550, 20, 30, 'käse'],
  [/käsespätzle|kässpätzle|mac ?(and|&|n) ?cheese/, G, 850, 30, 45, 'käse'],
  [/quesadilla/, G, 650, 28, 32, 'käse'],
  [/burrito/, G, 700, 30, 28],
  [/tacos?\b/, G, 550, 25, 25],
  [/wrap\b|wraps\b|-wrap/, G, 500, 22, 20],
  [/burger/, G, 750, 38, 40],
  [/fish\s*(&|and|und|n)\s*chips/, G, 850, 35, 45],
  [/wurstsalat/, G, 550, 25, 40],
  [/maultasche/, G, 600, 25, 25],
  [/dim sum|gyoza|dumpling|wan ?tan|wonton|teigtasche|pierogi|ravioli|tortellini/, G, 550, 20, 20],
  [/nasi goreng|bami goreng|fried rice|eierreis|gebratener reis|bratreis/, G, 650, 22, 25],
  [/risotto|paella|jambalaya/, G, 600, 15, 18],
  [/bowl/, G, 600, 22, 22],
  [/curry(?!wurst)|korma|masala|tikka|dal\b|dhal|gaeng/, G, 600, 18, 25],
  [/ramen|udon|laksa/, G, 550, 28, 18],
  [/\bpho\b|phở|bún/, G, 400, 22, 8], // Brühe mit Reisnudeln, deutlich leichter als Ramen
  [/\btang\b/, G, 450, 22, 15],
  [/chop suey|wok\b|stir.?fry/, G, 600, 22, 22],
  [/pfanne/, G, 550, 18, 25],
  [/\bpie\b|shepherd|shepard/, G, 650, 28, 32],
  [/eintopf|stew\b/, G, 450, 18, 20],
  [/chili con carne|chili sin carne/, G, 550, 28, 22],
  [/zwiebelkuchen|quiche|herzhafte tarte|lauchtorte|gemüsetorte/, G, 600, 18, 35],
  [/kaiserschmarrn|pfannkuchen|crêpe|crepe|waffel/, G, 550, 18, 22],
  [/overnight|oats|granola|porridge|müsli/, G, 400, 14, 14, 'topping'],
  [/bagel|ciabatta|seele|baguette|brötchen|sandwich|toast|bánh mì|banh mi|\bbrot\b|fladenbrot|panini/, G, 300, 10, 4],
  [/beilagenteller/, G, 500, 12, 18, 'teller'],

  // Hauptkomponenten ohne Beilage (Portion ca. 150–200 g, zubereitet)
  [/cordon bleu/, K, 650, 45, 40],
  [/schnitzel/, K, 550, 40, 30],
  [/currywurst/, K, 500, 18, 38],
  [/bratwurstschnecke/, K, 500, 20, 40],
  [/bratwurst|rostbratw|bockwurst|wiener würstchen|würstchen/, K, 400, 18, 32],
  [/mettwurst|kasseler|leberkäse|fleischkäse/, K, 500, 20, 42],
  [/spanferkel/, K, 450, 32, 32], // Braten, kein Bauchfleisch mit Fettschicht
  [/schweinebauch|haxe|eisbein/, K, 550, 30, 45],
  [/entenkeule/, K, 650, 40, 48],
  [/ente\b|entenbrust|pulled duck/, K, 400, 35, 25],
  [/hackbraten|frikadelle|bulette|klopse|köttbullar|meatballs|bällchen|cevapcici|kofta/, K, 400, 25, 28],
  [/roulade/, K, 400, 35, 22],
  [/gulasch|ragout|geschnetzelte|frikassee|gyros|stroganoff|pulled pork/, K, 350, 30, 18],
  [/bolognese|ragù|hackfleischsoße|hackfleischsauce/, K, 380, 22, 20],
  [/\w*braten\b|tafelspitz|lamm|hirsch|wild\b/, K, 400, 38, 22],
  [/steak|rind(?!er?brühe)|beef|kalb|schwein|pork|\bhack/, K, 350, 35, 18],
  [/hähnchen|huhn|hühner(?!brühe)|chicken|pute|geflügel/, K, 250, 35, 6],
  [/lachs/, K, 350, 30, 22],
  [/thunfisch/, K, 200, 25, 8],
  [/zander|barsch|seelachs|kabeljau|forelle|scholle|dorade|fischfilet|\bfisch\b/, K, 250, 32, 6],
  [/garnele|shrimps|scampi|gambas|calamari|tintenfisch/, K, 150, 20, 2],
  [/salami|schinken|pastrami|bacon|chorizo|putenbrust/, K, 150, 10, 12],
  [/falafel/, K, 450, 20, 25],
  [/halloumi/, K, 350, 25, 28],
  [/grünkern|bratling|patty|nuggets/, K, 350, 12, 18],
  [/tofu|tempeh|seitan|soja.?hack|no.?hack|veggie.?hack|beef strips|soja.?schnetzel/, K, 250, 18, 14],
  [/linsen|kichererbsen|bohnen.?(eintopf|chili)/, K, 200, 12, 2],
  [/\bei\b|eier|omelett/, K, 150, 7, 10],

  // Sättigungsbeilagen (Beilagenportion)
  [/pommes|fritten/, B, 400, 5, 20],
  [/kroketten|wedges/, B, 300, 4, 15],
  [/bratkartoffel|röstkartoffel|schwenkkartoffel|kartoffelwürfel|rösti/, B, 250, 4, 12],
  [/kartoffelsalat/, B, 250, 3, 14],
  [/püree|pürree|stampf/, B, 200, 4, 8],
  [/kartoffel|drillinge/, B, 150, 3, 1],
  [/(?<!milch)reis(?!nudel)|basmati|bulgur|couscous|quinoa|hirse|polenta|graupen/, B, 220, 5, 1],
  [/spaghetti|penne|fusilli|linguine|strozzapreti|tagliatelle|rigatoni|risoni|farfalle|makkaroni|spirelli|nudel|noodles|pasta|gnocchi/, B, 250, 9, 2],
  [/bratnudel|schupfnudel/, B, 350, 10, 12],
  [/knödel|klöße|kloß|spätzle/, B, 250, 5, 3],

  // Gemüse und Salat als Beilage
  [/gemüse|brokkoli|broccoli|blumenkohl|romanesco|spinat|karotte|möhre|bohne|erbse|kohl|zucchini|mangold|aubergine|paprika|tomate|pilz|champignon|lauch|kürbis|sellerie|rote bete|spargel|pak choi|sprossen|salat|slaw|rucola|ratatouille|sauerkraut|rübe|edamame|allerlei/, V, 90, 3, 3],

  // Extras: Zubereitung, Soßen, Fett (je Gruppe zählt der höchste Treffer)
  [/parmesan|grana padano|hartkäse|pecorino/, X, 80, 7, 6, 'käse'],
  [/(?<!fleisch|leber|hart)käse(?!kuchen)|cheddar|mozzarella|gruyere|feta|feto|ricotta|obazda|brie|camembert|gouda|emmentaler|überbacken|gratiniert/, X, 150, 10, 12, 'käse'],
  [/rahm|sahne|schmand|crème fraîche|creme fraiche|carbonara|béchamel|bechamel|mascarpone/, X, 120, 2, 12, 'rahm'],
  [/butter|hollandaise|bernaise|béarnaise|choron/, X, 120, 0, 13, 'butter'],
  [/paniert|frittiert|tempura|knusprig|crispy|backteig/, X, 150, 2, 12, 'frittiert'],
  [/speck|bacon/, X, 100, 5, 9, 'speck'],
  [/spiegelei|setzei|pochiertes ei/, X, 120, 7, 10, 'ei'],
  [/mayo|aioli|remoulade|cocktailsauce/, X, 120, 0, 13, 'mayo'],
  [/pesto/, X, 150, 3, 15, 'paste'],
  [/tahini|sesampaste|hummus|guacamole|avocado|erdnusssauce/, X, 100, 3, 10, 'paste'],
  [/kokos/, X, 120, 1, 12, 'kokos'],
  [/erdnüss|erdnuss|cashew|nüsse|mandel|pinienkern|walnuss|haselnuss/, X, 80, 4, 7, 'nuss'],
  [/sauce|soße|sosse|\bsc\.|jus\b|dip\b|dressing|vinaigrette|salsa|chutney|tzatziki|tzaziki/, X, 60, 0, 4, 'soße'],
  [/bbq|teriyaki|honig|sweet|süß-sauer|sweet-sour|karamel|glasiert|glacierte/, X, 50, 0, 0, 'süß'],
  [/röstzwiebel/, X, 60, 0, 5, 'röstzwiebel'],
  [/nachos|tortilla.?chips|croutons/, X, 200, 3, 12, 'chips'],
  [/caesar|cesar/, X, 150, 4, 15, 'caesar'],

  // Süßes (Dessertportion)
  [/cheesecake|käsekuchen|tiramisu/, D, 400, 7, 25],
  [/strudel|brownie|muffin|kuchen|torte|tarte|cookie/, D, 350, 5, 18],
  [/mousse/, D, 250, 5, 17],
  [/milchreis/, D, 300, 8, 7],
  [/pudding|grießbrei|griesbrei|creme|panna cotta|(?<!r)eis\b/, D, 250, 5, 8],
  [/grütze|grütze/, D, 180, 1, 0],
  [/quark|skyr/, D, 150, 14, 5],
  [/joghurt|schichtdessert|chia/, D, 150, 6, 5],
  [/kompott|obstsalat|\bobst\b|früchte|melone|beeren|mango|banane|pfirsich|kiwi|birne|ananas/, D, 100, 1, 0],
  [/dessert/, D, 250, 4, 10],
];

// Feste Werte der Rechnung je Größe. kcal und Protein laufen durch dieselben Schritte, damit beide zum selben
// erkannten Gericht passen; ausgewählt wird ein Bestandteil immer nach kcal (der schwerste Kern ist auch der Kern fürs Protein).
const PROFILES = {
  kcal: {
    clamp: [400, 1400], // Hauptgericht
    vegMain: 300, vegBonus: 50, vegSide: 130, salatBase: 150, topping: 100,
    soup: 120, soupEintopf: 300, soupCreme: 40, soupKern: 80,
    round: (v) => Math.max(50, Math.round(v / 50) * 50),
  },
  protein: {
    clamp: [10, 80],
    vegMain: 10, vegBonus: 3, vegSide: 3, salatBase: 4, topping: 3,
    soup: 4, soupEintopf: 12, soupCreme: 1, soupKern: 10,
    round: (v) => (v < 10 ? Math.round(v) : Math.round(v / 5) * 5),
  },
  fat: {
    clamp: [5, 90],
    vegMain: 15, vegBonus: 3, vegSide: 5, salatBase: 8, topping: 5,
    soup: 5, soupEintopf: 12, soupCreme: 3, soupKern: 5,
    round: (v) => (v < 10 ? Math.round(v) : Math.round(v / 5) * 5),
  },
};

function hits(text) {
  const out = { [G]: [], [K]: [], [B]: [], [V]: [], [X]: [], [D]: [], [S]: [], [T]: [], [N]: [] };
  for (const [re, role, kcal, protein, fat, tag] of TERMS) if (re.test(text)) out[role].push({ kcal, protein, fat, tag });
  return out;
}
const best = (list) => list.reduce((m, h) => (m && m.kcal >= h.kcal ? m : h), null);

function guessCategory(h, priceIntern) {
  if (h[N].length) return 'Salat';
  const main = h[G].length || h[K].length;
  if (h[T].length && !main) return 'Getränk';
  if (h[S].length && !h[G].length) return 'Suppe';
  if (h[D].length && !main && !h[B].length) return 'Dessert';
  if (!main && (h[B].length || h[V].length) && typeof priceIntern === 'number' && priceIntern < 1.5) return 'Beilage';
  return 'Hauptgericht';
}

function calc(f, h, text, slot, category) {
  const P = PROFILES[f];
  const val = (hit) => (hit ? hit[f] : 0);
  const top = (role) => val(best(h[role]));
  function extras(skip = new Set()) {
    const groups = new Map(); // je Gruppe der schwerste Treffer
    for (const x of h[X]) if (!skip.has(x.tag) && (!groups.has(x.tag) || x.kcal > groups.get(x.tag).kcal)) groups.set(x.tag, x);
    let sum = 0;
    for (const x of groups.values()) sum += x[f];
    return sum;
  }
  function main(clamp = true) {
    const g = best(h[G]);
    const k = top(K);
    const b = top(B);
    let base;
    if (g) base = g[f] + 0.4 * k;
    else if (h[K].length) base = k + b;
    else if (h[B].length) base = 2 * b;
    else if (h[D].length) base = 1.5 * top(D);
    else if (h[V].length) base = P.vegMain;
    else return undefined;
    // Ein fertiges Gericht hat Dressing, Toppings und Gemüse schon zum Teil drin: Extras zählen dort nur halb, Gemüse gar nicht.
    const x = extras(new Set(g && g.tag === 'käse' ? ['käse'] : []));
    let v = base + (g ? 0.5 * x : x) + (h[V].length && !g && (h[K].length || h[B].length) ? P.vegBonus : 0);
    if (clamp) v = Math.min(P.clamp[1], Math.max(P.clamp[0], v));
    return v;
  }

  switch (category) {
    case 'Salat':
      if (h[N].length) return null;
      if (h[G].length) return main();
      return P.salatBase + 0.6 * top(K) + top(B) + extras();
    case 'Getränk':
      return h[T].length ? top(T) : undefined;
    case 'Suppe': {
      if (h[G].length && !/eintopf/.test(text)) return main(); // Ramen, Pho: ein Hauptgericht im Suppen-Slot
      let v = h[S].length ? top(S) : h[G].length ? P.soupEintopf : P.soup;
      if (/creme|cremig/.test(text)) v += P.soupCreme;
      if (h[K].length) v += P.soupKern;
      v += extras(new Set(['soße']));
      // „(Groß)“ im Namen oder Kassen-Slot („Suppe Groß“ in Düsseldorf); \b kennt kein ß
      if (/(^|[^a-zäöüß])gro(ß|ss)($|[^a-zäöüß])/.test(`${text} | ${(slot || '').toLowerCase()}`)) v *= 1.6;
      return v;
    }
    case 'Dessert': {
      const sweet = best([...h[D], ...h[T]]); // Lassi im Dessert-Slot zählt wie ein Dessert
      if (!sweet && !h[B].length) return undefined;
      const base = sweet ? sweet[f] : 1.2 * top(B); // Milchreis, Grießbrei
      return base + (h[G].some((x) => x.tag === 'topping') ? P.topping : 0) + 0.5 * extras();
    }
    case 'Beilage': {
      const teller = h[G].find((x) => x.tag === 'teller');
      let v;
      if (h[K].length) v = 0.6 * top(K); // Topping: Hähnchenstreifen, Falafel
      else if (h[B].length) v = top(B);
      else if (teller) v = teller[f];
      else if (h[V].length) v = P.vegSide;
      else return undefined;
      return v + extras();
    }
    case 'Snack':
      if (!h[G].length && !h[K].length && h[D].length) return 1.5 * top(D) + extras();
      return main(false);
    default: {
      // „klein“ (kleine Portion, z. B. „Erbseneintopf klein“): 60 % ohne die Untergrenze für Hauptgerichte
      const klein = /(^|[^a-zäöüß])klein($|[^a-zäöüß])/.test(text);
      const v = main(!klein);
      return v != null && klein ? 0.6 * v : v;
    }
  }
}

function estimate(f, { name, description = '', priceIntern = null, category, slot = '' }) {
  const text = `${name || ''} | ${description || ''}`.toLowerCase();
  const h = hits(text);
  // Ohne passenden Begriff keine Zahl: lieber „unbekannt“ als ein Durchschnittswert nach Preis.
  const v = calc(f, h, text, slot, category || guessCategory(h, priceIntern));
  return v == null ? null : PROFILES[f].round(v);
}

/**
 * @param {{name: string, description?: string, priceIntern?: number|null, category?: string, slot?: string}} dish
 *   slot: Kassen-Slot, nur für die Portionsgröße („Suppe Groß“)
 * @returns {number|null} geschätzte kcal (auf 50 gerundet) oder null, wenn nicht sinnvoll schätzbar
 */
export function estimateKcal(dish) {
  return estimate('kcal', dish);
}

/**
 * Gleiche Begriffe und Rechnung wie estimateKcal, mit den Proteinwerten aus TERMS.
 * @returns {number|null} geschätzte Gramm Protein (ab 10 g auf 5 gerundet, darunter auf 1) oder null
 */
export function estimateProtein(dish) {
  return estimate('protein', dish);
}

/**
 * Gleiche Begriffe und Rechnung wie estimateKcal, mit den Fettwerten aus TERMS.
 * @returns {number|null} geschätzte Gramm Fett (ab 10 g auf 5 gerundet, darunter auf 1) oder null
 */
export function estimateFat(dish) {
  return estimate('fat', dish);
}
