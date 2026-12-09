// Grobe Kalorien- und Proteinschätzung per Baukasten.
// Die Upstream-API liefert keine Nährwerte (nutrientValues ist leer). Statt eines einzigen Stichworts zählt hier
// jeder Bestandteil: Name und Beschreibung werden gegen eine lange Begriffsliste geprüft, jeder Treffer hat eine Rolle
// und Werte (kcal, Gramm Protein) für eine typische Kantinenportion. Genauigkeit etwa ±30 %.
// estimateKcal und estimateProtein rechnen mit denselben Schritten, nur mit der jeweils anderen Spalte.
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
// Passt kein Begriff, entscheidet der Preis (Beilage / Snack / Hauptgericht).
//
// Neue oder falsch geschätzte Gerichte: Begriff in TERMS ergänzen oder seinen Wert anpassen. Die Reihenfolge spielt
// keine Rolle, innerhalb einer Rolle zählt der höchste Treffer.

const G = 'gericht', K = 'kern', B = 'beilage', V = 'gemüse', X = 'extra', D = 'süß', S = 'suppe', T = 'getränk', N = 'keins';

// [Begriff (RegExp auf Kleinbuchstaben), Rolle, kcal, Gramm Protein, Gruppe bzw. Merkmal]
// Merkmale bei gericht: 'käse' = Käse schon eingerechnet (Pizza, Auflauf), 'teller' = Beilagenteller,
// 'topping' = Müsli/Granola, das im Dessert als Topping zählt.
export const TERMS = [
  // nicht schätzbar
  [/salatbar|pro (1 )?kg/, N, null, null],

  // Getränke
  [/smoothie/, T, 180, 4],
  [/limonade|schorle|eistee|saft\b/, T, 110, 0],
  [/lassi/, T, 200, 8],
  [/kakao|latte|cappuccino/, T, 150, 8],

  // Suppen (kleine Portion; Ramen & Co. sind Gerichte)
  [/brühe|bouillon|consommé|consomme|klare/, S, 80, 3],
  [/suppe|cremesuppe|kaltschale/, S, 150, 5],

  // Fertige Gerichte mit Sättigungsbeilage
  [/pizza/, G, 850, 32, 'käse'],
  [/calzone/, G, 900, 38, 'käse'],
  [/flammkuchen/, G, 750, 25, 'käse'],
  [/lasagne/, G, 700, 28, 'käse'],
  [/moussaka/, G, 650, 30, 'käse'],
  [/al forno|auflauf/, G, 650, 28, 'käse'],
  [/gratin/, G, 550, 20, 'käse'],
  [/käsespätzle|kässpätzle|mac ?(and|&|n) ?cheese/, G, 850, 30, 'käse'],
  [/quesadilla/, G, 650, 28, 'käse'],
  [/burrito/, G, 700, 30],
  [/tacos?\b/, G, 550, 25],
  [/wrap\b|wraps\b|-wrap/, G, 500, 22],
  [/burger/, G, 750, 38],
  [/fish\s*(&|and|und|n)\s*chips/, G, 850, 35],
  [/wurstsalat/, G, 550, 25],
  [/maultasche/, G, 600, 25],
  [/dim sum|gyoza|dumpling|wan ?tan|wonton|teigtasche|pierogi|ravioli|tortellini/, G, 550, 20],
  [/nasi goreng|bami goreng|fried rice|eierreis|gebratener reis|bratreis/, G, 650, 22],
  [/risotto|paella|jambalaya/, G, 600, 15],
  [/bowl/, G, 600, 22],
  [/curry|korma|masala|tikka|dal\b|dhal|gaeng/, G, 600, 18],
  [/ramen|\bpho\b|phở|bún|udon|laksa/, G, 550, 28],
  [/\btang\b/, G, 450, 22],
  [/chop suey|wok\b|stir.?fry/, G, 600, 22],
  [/pfanne/, G, 550, 18],
  [/\bpie\b|shepherd|shepard/, G, 650, 28],
  [/eintopf|stew\b/, G, 450, 18],
  [/chili con carne|chili sin carne/, G, 550, 28],
  [/zwiebelkuchen|quiche|herzhafte tarte|lauchtorte|gemüsetorte/, G, 600, 18],
  [/kaiserschmarrn|pfannkuchen|crêpe|crepe|waffel/, G, 550, 18],
  [/overnight|oats|granola|porridge|müsli/, G, 400, 14, 'topping'],
  [/bagel|ciabatta|seele|baguette|brötchen|sandwich|toast|bánh mì|banh mi|\bbrot\b|fladenbrot|panini/, G, 300, 10],
  [/beilagenteller/, G, 500, 12, 'teller'],

  // Hauptkomponenten ohne Beilage (Portion ca. 150–200 g, zubereitet)
  [/cordon bleu/, K, 650, 45],
  [/schnitzel/, K, 550, 40],
  [/currywurst/, K, 500, 18],
  [/bratwurstschnecke/, K, 500, 20],
  [/bratwurst|rostbratw|bockwurst|wiener würstchen|würstchen/, K, 400, 18],
  [/mettwurst|kasseler|leberkäse|fleischkäse/, K, 450, 22],
  [/schweinebauch|spanferkel|haxe|eisbein/, K, 550, 30],
  [/entenkeule/, K, 500, 35],
  [/ente\b|entenbrust|pulled duck/, K, 400, 35],
  [/hackbraten|frikadelle|bulette|klopse|köttbullar|meatballs|bällchen|cevapcici|kofta/, K, 400, 25],
  [/roulade/, K, 400, 35],
  [/gulasch|ragout|ragù|geschnetzelte|frikassee|gyros|stroganoff|bolognese|pulled pork/, K, 400, 32],
  [/\w*braten\b|tafelspitz|lamm|hirsch|wild\b/, K, 400, 38],
  [/steak|rind|beef|kalb|schwein|pork|\bhack/, K, 350, 35],
  [/hähnchen|huhn|hühner|chicken|pute|geflügel/, K, 250, 35],
  [/lachs/, K, 350, 30],
  [/thunfisch/, K, 200, 25],
  [/zander|barsch|seelachs|kabeljau|forelle|scholle|dorade|fischfilet|\bfisch\b/, K, 250, 32],
  [/garnele|shrimps|scampi|gambas|calamari|tintenfisch/, K, 150, 20],
  [/salami|schinken|pastrami|bacon|chorizo|putenbrust/, K, 150, 10],
  [/falafel/, K, 450, 20],
  [/halloumi/, K, 350, 25],
  [/grünkern|bratling|patty|nuggets/, K, 350, 12],
  [/tofu|tempeh|seitan|soja.?hack|no.?hack|veggie.?hack|beef strips|soja.?schnetzel/, K, 250, 18],
  [/linsen|kichererbsen|bohnen.?(eintopf|chili)/, K, 200, 12],
  [/\bei\b|eier|spiegelei|omelett/, K, 150, 7],

  // Sättigungsbeilagen (Beilagenportion)
  [/pommes|fritten/, B, 350, 5],
  [/kroketten|wedges/, B, 300, 4],
  [/bratkartoffel|röstkartoffel|schwenkkartoffel|kartoffelwürfel|rösti/, B, 250, 4],
  [/kartoffelsalat/, B, 250, 3],
  [/püree|pürree|stampf/, B, 200, 4],
  [/kartoffel|drillinge/, B, 150, 3],
  [/(?<!milch)reis(?!nudel)|basmati|bulgur|couscous|quinoa|hirse|polenta|graupen/, B, 220, 5],
  [/spaghetti|penne|fusilli|linguine|strozzapreti|tagliatelle|rigatoni|risoni|farfalle|makkaroni|spirelli|nudel|noodles|pasta|gnocchi/, B, 300, 10],
  [/bratnudel|schupfnudel/, B, 350, 10],
  [/knödel|klöße|kloß|spätzle/, B, 250, 5],

  // Gemüse und Salat als Beilage
  [/gemüse|brokkoli|broccoli|blumenkohl|romanesco|spinat|karotte|möhre|bohne|erbse|kohl|zucchini|mangold|aubergine|paprika|tomate|pilz|champignon|lauch|kürbis|sellerie|rote bete|spargel|pak choi|sprossen|salat|slaw|rucola|ratatouille|sauerkraut|rübe|edamame/, V, 90, 3],

  // Extras: Zubereitung, Soßen, Fett (je Gruppe zählt der höchste Treffer)
  [/käse|cheddar|mozzarella|parmesan|grana padano|gruyere|feta|feto|ricotta|obazda|brie|camembert|gouda|emmentaler|überbacken|gratiniert/, X, 150, 10, 'käse'],
  [/rahm|sahne|schmand|crème fraîche|creme fraiche|carbonara|béchamel|bechamel|mascarpone/, X, 120, 2, 'rahm'],
  [/butter|hollandaise|bernaise|béarnaise|choron/, X, 120, 0, 'butter'],
  [/paniert|frittiert|tempura|knusprig|crispy|backteig/, X, 150, 2, 'frittiert'],
  [/speck|bacon/, X, 100, 5, 'speck'],
  [/mayo|aioli|remoulade|cocktailsauce/, X, 120, 0, 'mayo'],
  [/pesto|tahini|sesampaste|hummus|guacamole|avocado|erdnusssauce/, X, 100, 3, 'paste'],
  [/kokos/, X, 120, 1, 'kokos'],
  [/erdnüss|erdnuss|cashew|nüsse|mandel|pinienkern|walnuss|haselnuss/, X, 80, 4, 'nuss'],
  [/sauce|soße|sosse|\bsc\.|jus\b|dip\b|dressing|vinaigrette|salsa|chutney|tzatziki|tzaziki/, X, 60, 0, 'soße'],
  [/bbq|teriyaki|honig|sweet|süß-sauer|sweet-sour|karamel|glasiert|glacierte/, X, 50, 0, 'süß'],
  [/röstzwiebel/, X, 60, 0, 'röstzwiebel'],
  [/nachos|tortilla.?chips|croutons/, X, 200, 3, 'chips'],
  [/caesar|cesar/, X, 150, 4, 'caesar'],

  // Süßes (Dessertportion)
  [/cheesecake|käsekuchen|tiramisu/, D, 400, 7],
  [/strudel|brownie|muffin|kuchen|torte|tarte|cookie/, D, 350, 5],
  [/mousse|milchreis/, D, 300, 6],
  [/pudding|grießbrei|griesbrei|creme|panna cotta|eis\b/, D, 250, 5],
  [/grütze|grütze/, D, 180, 1],
  [/quark|skyr/, D, 150, 14],
  [/joghurt|schichtdessert|chia/, D, 150, 6],
  [/kompott|obstsalat|\bobst\b|früchte|melone|beeren/, D, 100, 1],
  [/dessert/, D, 250, 4],
];

// Feste Werte der Rechnung je Größe. kcal und Protein laufen durch dieselben Schritte, damit beide zum selben
// erkannten Gericht passen; ausgewählt wird ein Bestandteil immer nach kcal (der schwerste Kern ist auch der Kern fürs Protein).
const PROFILES = {
  kcal: {
    clamp: [400, 1400], // Hauptgericht
    vegMain: 300, vegBonus: 50, vegSide: 90, salatBase: 150, topping: 100,
    soup: 150, soupEintopf: 300, soupCreme: 60, soupKern: 80,
    byPrice: [150, 350, 650],
    round: (v) => Math.max(50, Math.round(v / 50) * 50),
  },
  protein: {
    clamp: [10, 80],
    vegMain: 10, vegBonus: 3, vegSide: 3, salatBase: 4, topping: 3,
    soup: 5, soupEintopf: 12, soupCreme: 1, soupKern: 10,
    byPrice: [4, 12, 30],
    round: (v) => (v < 10 ? Math.round(v) : Math.round(v / 5) * 5),
  },
};

function hits(text) {
  const out = { [G]: [], [K]: [], [B]: [], [V]: [], [X]: [], [D]: [], [S]: [], [T]: [], [N]: [] };
  for (const [re, role, kcal, protein, tag] of TERMS) if (re.test(text)) out[role].push({ kcal, protein, tag });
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
      if (!h[D].length && !h[B].length) return undefined;
      const base = h[D].length ? top(D) : 1.2 * top(B); // Milchreis, Grießbrei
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
    default:
      return main();
  }
}

function estimate(f, { name, description = '', priceIntern = null, category, slot = '' }) {
  const text = `${name || ''} | ${description || ''}`.toLowerCase();
  const h = hits(text);
  let v = calc(f, h, text, slot, category || guessCategory(h, priceIntern));
  if (v === undefined) {
    const [low, mid, high] = PROFILES[f].byPrice;
    v = typeof priceIntern === 'number' ? (priceIntern < 1.5 ? low : priceIntern < 3.2 ? mid : high) : null;
  }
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
