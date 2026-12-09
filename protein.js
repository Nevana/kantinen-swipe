// Grobe Proteinschätzung per Faustregel (Gramm pro Portion).
// Die Upstream-API liefert keine Nährwerte. Die Werte sind typische Kantinenportionen, geschätzt anhand
// von Stichworten im Gerichtsnamen. Genauigkeit etwa ±30 %.
//
// Ablauf wie in kcal.js: Erst nur der Name (erste Regel gewinnt), dann Name + Beschreibung.
// Passt keine Regel, entscheidet der Preis (Beilage / Snack / Hauptgericht).
// Die Reihenfolge ist wichtig: Spezifisches vor Allgemeinem, Hauptgerichte vor Beilagen.

const RULES = [
  // nicht schätzbar
  [/salatbar/, null],

  // Getränke
  [/smoothie/, 4],
  [/limonade|schorle|eistee/, 0],
  [/lassi/, 8],

  // Suppen (Ramen & Co. als Hauptgericht)
  [/ramen|\btang\b|\bpho\b|bún/, 25],
  [/suppe|eintopf/, 8],

  // Hauptgerichte
  [/pizza|calzone|flammkuchen/, 35],
  [/lasagne|moussaka/, 35],
  [/schnitzel|cordon bleu/, 45],
  [/currywurst|bratwurst/, 30],
  [/fish\s*(&|and|und)\s*chips/, 35],
  [/wurstsalat/, 30],
  [/maultasche/, 25],
  [/nasi goreng|bami goreng|fried rice/, 25],
  [/burger/, 35],
  [/risotto/, 18],
  [/gratin|auflauf/, 25],
  [/falafel/, 25],
  [/tacos|burrito|quesadilla/, 30],
  [/knödel|klöße|spätzle/, 20],
  [/caesar|cesar/, 25],
  [/bowl/, 30],
  [/curry/, 30],
  [/spaghetti|penne|fusilli|linguine|strozzapreti|tagliatelle|rigatoni|tortellini|ravioli|gnocchi|risoni|nudel|pasta/, 25],
  [/frikassee|geschnetzelte|gulasch|ragout|chop suey/, 40],
  [/pfanne/, 30],
  [/meatballs|bällchen|frikadelle|bulette|köttbullar/, 35],
  [/shrimps|garnele/, 30],
  [/lachs/, 35],
  [/zander|barsch|seelachs|kabeljau|forelle|fischfilet|\bfisch\b/, 35],
  [/hähnchen|huhn|chicken|pute|rind|beef|schwein|kalb|steak|\w*braten\b/, 45],
  [/tofu|tempeh|seitan|linsen|kichererbse|dal\b|dhal/, 25],

  // Snacks / Frühstück
  [/overnight|oats|granola|porridge/, 15],
  [/bagel|ciabatta|seele|baguette|brötchen|sandwich|wrap|bánh mì|toast/, 18],

  // Desserts
  [/obstsalat|obst\b|früchte/, 2],
  [/cheesecake|kuchen|tarte|brownie|muffin/, 6],
  [/müsli/, 8],
  [/quark/, 15],
  [/joghurt/, 8],
  [/pudding|creme|mousse|grütze/, 6],

  // Beilagen
  [/pommes|kroketten|wedges/, 5],
  [/bratkartoffel|röstkartoffel|schwenkkartoffel|rösti/, 4],
  [/püree|kartoffel/, 4],
  [/reis/, 5],
  [/salat/, 4],
  [/gemüse|brokkoli|blumenkohl|romanesco|spinat|karotte|möhre|bohne|erbse|kohl|zucchini|mangold/, 4],
];

function byRules(text) {
  for (const [re, g] of RULES) if (re.test(text)) return { hit: true, g };
  return { hit: false };
}

/**
 * @param {{name: string, description?: string, priceIntern?: number|null}} dish
 * @returns {number|null} geschätzte Gramm Protein (auf 5 gerundet, Werte unter 10 auf 1) oder null
 */
export function estimateProtein({ name, description = '', priceIntern = null }) {
  const n = (name || '').toLowerCase();
  let r = byRules(n);
  if (!r.hit) r = byRules(`${n} | ${(description || '').toLowerCase()}`);
  let g;
  if (r.hit) g = r.g;
  else if (typeof priceIntern === 'number') g = priceIntern < 1.5 ? 4 : priceIntern < 3.2 ? 12 : 30;
  else g = null;
  if (g == null) return null;
  return g < 10 ? Math.round(g) : Math.round(g / 5) * 5;
}
