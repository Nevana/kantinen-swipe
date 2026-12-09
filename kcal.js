// Grobe Kalorienschätzung per Baukasten.
// Die Upstream-API liefert keine Nährwerte (nutrientValues ist leer). Statt eines einzigen Stichworts zählt hier
// jeder Bestandteil: Name und Beschreibung werden gegen eine lange Begriffsliste geprüft, jeder Treffer hat eine Rolle
// und einen Wert für eine typische Kantinenportion. Genauigkeit etwa ±30 %.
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

// [Begriff (RegExp auf Kleinbuchstaben), Rolle, kcal, Gruppe bzw. Merkmal]
// Bei gericht bedeutet das Merkmal 'käse', dass Käse schon eingerechnet ist (Pizza, Auflauf).
export const TERMS = [
  // nicht schätzbar
  [/salatbar|pro (1 )?kg/, N, null],

  // Getränke
  [/smoothie/, T, 180],
  [/limonade|schorle|eistee|saft\b/, T, 110],
  [/lassi/, T, 200],
  [/kakao|latte|cappuccino/, T, 150],

  // Suppen (kleine Portion; Ramen & Co. sind Gerichte)
  [/brühe|bouillon|consommé|consomme|klare/, S, 80],
  [/suppe|cremesuppe|kaltschale/, S, 150],

  // Fertige Gerichte mit Sättigungsbeilage
  [/pizza/, G, 850, 'käse'],
  [/calzone/, G, 900, 'käse'],
  [/flammkuchen/, G, 750, 'käse'],
  [/lasagne/, G, 700, 'käse'],
  [/moussaka/, G, 650, 'käse'],
  [/al forno|auflauf/, G, 650, 'käse'],
  [/gratin/, G, 550, 'käse'],
  [/käsespätzle|kässpätzle|mac ?(and|&|n) ?cheese/, G, 850, 'käse'],
  [/quesadilla/, G, 650, 'käse'],
  [/burrito/, G, 700],
  [/tacos?\b/, G, 550],
  [/wrap\b|wraps\b|-wrap/, G, 500],
  [/burger/, G, 750],
  [/fish\s*(&|and|und|n)\s*chips/, G, 850],
  [/wurstsalat/, G, 550],
  [/maultasche/, G, 600],
  [/dim sum|gyoza|dumpling|wan ?tan|wonton|teigtasche|pierogi|ravioli|tortellini/, G, 550],
  [/nasi goreng|bami goreng|fried rice|eierreis|gebratener reis|bratreis/, G, 650],
  [/risotto|paella|jambalaya/, G, 600],
  [/bowl/, G, 600],
  [/curry|korma|masala|tikka|dal\b|dhal|gaeng/, G, 600],
  [/ramen|\bpho\b|phở|bún|udon|laksa/, G, 550],
  [/\btang\b/, G, 450],
  [/chop suey|wok\b|stir.?fry/, G, 600],
  [/pfanne/, G, 550],
  [/\bpie\b|shepherd|shepard/, G, 650],
  [/eintopf|stew\b/, G, 450],
  [/chili con carne|chili sin carne/, G, 550],
  [/zwiebelkuchen|quiche|herzhafte tarte|lauchtorte|gemüsetorte/, G, 600],
  [/kaiserschmarrn|pfannkuchen|crêpe|crepe|waffel/, G, 550],
  [/overnight|oats|granola|porridge|müsli/, G, 400],
  [/bagel|ciabatta|seele|baguette|brötchen|sandwich|toast|bánh mì|banh mi|\bbrot\b|fladenbrot|panini/, G, 300],
  [/beilagenteller/, G, 500],

  // Hauptkomponenten ohne Beilage (Portion ca. 150–200 g, zubereitet)
  [/cordon bleu/, K, 650],
  [/schnitzel/, K, 550],
  [/currywurst/, K, 500],
  [/bratwurstschnecke/, K, 500],
  [/bratwurst|rostbratw|bockwurst|wiener würstchen|würstchen/, K, 400],
  [/mettwurst|kasseler|leberkäse|fleischkäse/, K, 450],
  [/schweinebauch|spanferkel|haxe|eisbein/, K, 550],
  [/entenkeule/, K, 500],
  [/ente\b|entenbrust|pulled duck/, K, 400],
  [/hackbraten|frikadelle|bulette|klopse|köttbullar|meatballs|bällchen|cevapcici|kofta/, K, 400],
  [/roulade/, K, 400],
  [/gulasch|ragout|ragù|geschnetzelte|frikassee|gyros|stroganoff|bolognese|pulled pork/, K, 400],
  [/\w*braten\b|tafelspitz|lamm|hirsch|wild\b/, K, 400],
  [/steak|rind|beef|kalb|schwein|pork|\bhack/, K, 350],
  [/hähnchen|huhn|hühner|chicken|pute|geflügel/, K, 250],
  [/lachs/, K, 350],
  [/thunfisch/, K, 200],
  [/zander|barsch|seelachs|kabeljau|forelle|scholle|dorade|fischfilet|\bfisch\b/, K, 250],
  [/garnele|shrimps|scampi|gambas|calamari|tintenfisch/, K, 150],
  [/salami|schinken|pastrami|bacon|chorizo|putenbrust/, K, 150],
  [/falafel/, K, 450],
  [/halloumi/, K, 350],
  [/grünkern|bratling|patty|nuggets/, K, 350],
  [/tofu|tempeh|seitan|soja.?hack|no.?hack|veggie.?hack|beef strips|soja.?schnetzel/, K, 250],
  [/linsen|kichererbsen|bohnen.?(eintopf|chili)/, K, 200],
  [/\bei\b|eier|spiegelei|omelett/, K, 150],

  // Sättigungsbeilagen (Beilagenportion)
  [/pommes|fritten/, B, 350],
  [/kroketten|wedges/, B, 300],
  [/bratkartoffel|röstkartoffel|schwenkkartoffel|kartoffelwürfel|rösti/, B, 250],
  [/kartoffelsalat/, B, 250],
  [/püree|pürree|stampf/, B, 200],
  [/kartoffel|drillinge/, B, 150],
  [/(?<!milch)reis(?!nudel)|basmati|bulgur|couscous|quinoa|hirse|polenta|graupen/, B, 220],
  [/spaghetti|penne|fusilli|linguine|strozzapreti|tagliatelle|rigatoni|risoni|farfalle|makkaroni|spirelli|nudel|noodles|pasta|gnocchi/, B, 300],
  [/bratnudel|schupfnudel/, B, 350],
  [/knödel|klöße|kloß|spätzle/, B, 250],

  // Gemüse und Salat als Beilage
  [/gemüse|brokkoli|broccoli|blumenkohl|romanesco|spinat|karotte|möhre|bohne|erbse|kohl|zucchini|mangold|aubergine|paprika|tomate|pilz|champignon|lauch|kürbis|sellerie|rote bete|spargel|pak choi|sprossen|salat|slaw|rucola|ratatouille|sauerkraut|rübe|edamame/, V, 90],

  // Extras: Zubereitung, Soßen, Fett (je Gruppe zählt der höchste Treffer)
  [/käse|cheddar|mozzarella|parmesan|grana padano|gruyere|feta|feto|ricotta|obazda|brie|camembert|gouda|emmentaler|überbacken|gratiniert/, X, 150, 'käse'],
  [/rahm|sahne|schmand|crème fraîche|creme fraiche|carbonara|béchamel|bechamel|mascarpone/, X, 120, 'rahm'],
  [/butter|hollandaise|bernaise|béarnaise|choron/, X, 120, 'butter'],
  [/paniert|frittiert|tempura|knusprig|crispy|backteig/, X, 150, 'frittiert'],
  [/speck|bacon/, X, 100, 'speck'],
  [/mayo|aioli|remoulade|cocktailsauce/, X, 120, 'mayo'],
  [/pesto|tahini|sesampaste|hummus|guacamole|avocado|erdnusssauce/, X, 100, 'paste'],
  [/kokos/, X, 120, 'kokos'],
  [/erdnüss|erdnuss|cashew|nüsse|mandel|pinienkern|walnuss|haselnuss/, X, 80, 'nuss'],
  [/sauce|soße|sosse|\bsc\.|jus\b|dip\b|dressing|vinaigrette|salsa|chutney|tzatziki|tzaziki/, X, 60, 'soße'],
  [/bbq|teriyaki|honig|sweet|süß-sauer|sweet-sour|karamel|glasiert|glacierte/, X, 50, 'süß'],
  [/röstzwiebel/, X, 60, 'röstzwiebel'],
  [/nachos|tortilla.?chips|croutons/, X, 200, 'chips'],
  [/caesar|cesar/, X, 150, 'caesar'],

  // Süßes (Dessertportion)
  [/cheesecake|käsekuchen|tiramisu/, D, 400],
  [/strudel|brownie|muffin|kuchen|torte|tarte|cookie/, D, 350],
  [/mousse|milchreis/, D, 300],
  [/pudding|grießbrei|griesbrei|creme|panna cotta|eis\b/, D, 250],
  [/grütze|grütze/, D, 180],
  [/joghurt|quark|skyr|schichtdessert|chia/, D, 150],
  [/kompott|obstsalat|\bobst\b|früchte|melone|beeren/, D, 100],
  [/dessert/, D, 250],
];

const MAIN_CLAMP = [400, 1400];

function hits(text) {
  const out = { [G]: [], [K]: [], [B]: [], [V]: [], [X]: [], [D]: [], [S]: [], [T]: [], [N]: [] };
  for (const [re, role, kcal, tag] of TERMS) if (re.test(text)) out[role].push({ kcal, tag });
  return out;
}
const best = (list) => list.reduce((m, h) => (m && m.kcal >= h.kcal ? m : h), null);
const maxOf = (list) => (list.length ? best(list).kcal : 0);

function extras(h, skip = new Set()) {
  const groups = new Map();
  for (const x of h[X]) if (!skip.has(x.tag)) groups.set(x.tag, Math.max(groups.get(x.tag) || 0, x.kcal));
  let sum = 0;
  for (const v of groups.values()) sum += v;
  return sum;
}

function guessCategory(h, priceIntern) {
  if (h[N].length) return 'Salat';
  const main = h[G].length || h[K].length;
  if (h[T].length && !main) return 'Getränk';
  if (h[S].length && !h[G].length) return 'Suppe';
  if (h[D].length && !main && !h[B].length) return 'Dessert';
  if (!main && (h[B].length || h[V].length) && typeof priceIntern === 'number' && priceIntern < 1.5) return 'Beilage';
  return 'Hauptgericht';
}

function main(h, { clamp = true } = {}) {
  const g = best(h[G]);
  const k = maxOf(h[K]);
  const b = maxOf(h[B]);
  let base;
  if (g) base = g.kcal + 0.4 * k;
  else if (k) base = k + b;
  else if (b) base = 2 * b;
  else if (h[D].length) base = 1.5 * maxOf(h[D]);
  else if (h[V].length) base = 300;
  else return null;
  // Ein fertiges Gericht hat Dressing, Toppings und Gemüse schon zum Teil drin: Extras zählen dort nur halb, Gemüse gar nicht.
  const x = extras(h, new Set(g && g.tag === 'käse' ? ['käse'] : []));
  let kcal = base + (g ? 0.5 * x : x) + (h[V].length && !g && (k || b) ? 50 : 0);
  if (clamp) kcal = Math.min(MAIN_CLAMP[1], Math.max(MAIN_CLAMP[0], kcal));
  return kcal;
}

function byCategory(category, h, text, slot) {
  switch (category) {
    case 'Salat': {
      if (h[N].length) return null;
      if (h[G].length) return main(h);
      return 150 + 0.6 * maxOf(h[K]) + maxOf(h[B]) + extras(h);
    }
    case 'Getränk':
      return h[T].length ? maxOf(h[T]) : undefined;
    case 'Suppe': {
      if (h[G].length && !/eintopf/.test(text)) return main(h); // Ramen, Pho: ein Hauptgericht im Suppen-Slot
      let kcal = h[S].length ? maxOf(h[S]) : h[G].length ? 300 : 150;
      if (/creme|cremig/.test(text)) kcal += 60;
      if (h[K].length) kcal += 80;
      kcal += extras(h, new Set(['soße']));
      // „(Groß)“ im Namen oder Kassen-Slot („Suppe Groß“ in Düsseldorf); \b kennt kein ß
      if (/(^|[^a-zäöüß])gro(ß|ss)($|[^a-zäöüß])/.test(`${text} | ${(slot || '').toLowerCase()}`)) kcal *= 1.6;
      return kcal;
    }
    case 'Dessert': {
      if (!h[D].length && !h[B].length) return undefined;
      const base = h[D].length ? maxOf(h[D]) : 1.2 * maxOf(h[B]); // Milchreis, Grießbrei
      const g = h[G].filter((x) => x.kcal <= 400); // Müsli/Granola als Topping
      return base + (g.length ? 100 : 0) + 0.5 * extras(h);
    }
    case 'Beilage': {
      const g = h[G].find((x) => x.kcal >= 450 && x.kcal <= 550 && h[K].length === 0) || null;
      let kcal;
      if (h[K].length) kcal = 0.6 * maxOf(h[K]); // Topping: Hähnchenstreifen, Falafel
      else if (h[B].length) kcal = maxOf(h[B]);
      else if (g) kcal = g.kcal; // Beilagenteller
      else if (h[V].length) kcal = 90;
      else return undefined;
      return kcal + extras(h);
    }
    case 'Snack': {
      if (!h[G].length && !h[K].length && h[D].length) return 1.5 * maxOf(h[D]) + extras(h);
      return main(h, { clamp: false }) ?? undefined;
    }
    default:
      return main(h) ?? undefined;
  }
}

/**
 * @param {{name: string, description?: string, priceIntern?: number|null, category?: string, slot?: string}} dish
 *   slot: Kassen-Slot, nur für die Portionsgröße („Suppe Groß“)
 * @returns {number|null} geschätzte kcal (auf 50 gerundet) oder null, wenn nicht sinnvoll schätzbar
 */
export function estimateKcal({ name, description = '', priceIntern = null, category, slot = '' }) {
  const text = `${name || ''} | ${description || ''}`.toLowerCase();
  const h = hits(text);
  let kcal = byCategory(category || guessCategory(h, priceIntern), h, text, slot);
  if (kcal === undefined) {
    kcal = typeof priceIntern === 'number' ? (priceIntern < 1.5 ? 150 : priceIntern < 3.2 ? 350 : 650) : null;
  }
  return kcal == null ? null : Math.max(50, Math.round(kcal / 50) * 50);
}
