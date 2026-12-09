// Grobe Kalorienschätzung per Faustregel.
// Die Upstream-API liefert keine Nährwerte (nutrientValues ist leer). Die Werte hier sind
// typische Portionsgrößen in Kantinen, geschätzt anhand von Stichworten im Gerichtsnamen. Genauigkeit etwa ±30 %.
//
// Ablauf: Erst wird nur der Name gegen die Regeln geprüft (erste Regel gewinnt), dann der Name
// zusammen mit der Beschreibung. Passt keine Regel, entscheidet der Preis (Beilage / Snack / Hauptgericht).
// Die Reihenfolge ist wichtig: Spezifisches steht vor Allgemeinem, Hauptgerichte stehen vor Beilagen
// (sonst würde z. B. "Spitzkohlpfanne" als Gemüsebeilage zählen).

const RULES = [
  // nicht schätzbar
  [/salatbar/, null],

  // Getränke
  [/smoothie/, 180],
  [/limonade|schorle|eistee/, 120],
  [/lassi/, 200],

  // Suppen (kleine Portion; Ramen & Co. weiter unten als Hauptgericht)
  [/ramen|\btang\b|\bpho\b|bún/, 550],
  [/grünkohl/, 750], // Grünkohl mit Wurst ist ein Hauptgericht, auch als „Eintopf“
  [/suppe|eintopf/, 200],

  // Hauptgerichte
  [/pizza|calzone|flammkuchen/, 900],
  [/lasagne|moussaka/, 750],
  [/schnitzel|cordon bleu/, 900],
  [/currywurst|bratwurst/, 850],
  [/fish\s*(&|and|und)\s*chips/, 950],
  [/wurstsalat/, 800],
  [/maultasche/, 700],
  [/nasi goreng|bami goreng|fried rice/, 700],
  [/burger/, 850],
  [/risotto/, 600],
  [/gratin|auflauf/, 550],
  [/bowl/, 600], // vor Falafel: „Bowl mit Falafel“ ist eine Bowl, kein Teller frittierter Falafel
  [/falafel/, 750],
  [/tacos|burrito|quesadilla/, 600],
  [/knödel|klöße|spätzle/, 650],
  [/caesar|cesar/, 350],
  [/curry/, 650],
  [/spaghetti|penne|fusilli|linguine|strozzapreti|tagliatelle|rigatoni|tortellini|ravioli|gnocchi|risoni|nudel|pasta/, 700],
  [/frikassee|geschnetzelte|gulasch|ragout|chop suey/, 600],
  [/pfanne/, 600],
  [/meatballs|bällchen|frikadelle|bulette|köttbullar/, 600],
  [/shrimps|garnele/, 250],
  [/lachs/, 450],
  [/zander|barsch|seelachs|kabeljau|forelle|fischfilet|\bfisch\b/, 600],
  [/hähnchen|huhn|chicken|pute|rind|beef|schwein|kalb|lamm|steak|\w*braten\b/, 650], // "braten\b" trifft Sauerbraten, nicht "gebratener"

  // Snacks / Frühstück (Campus Bistro)
  [/overnight|oats|granola|porridge/, 400],
  [/bagel|ciabatta|seele|baguette|brötchen|sandwich|wrap|bánh mì|toast/, 450],

  // Desserts
  [/obstsalat|obst\b|früchte/, 120],
  [/cheesecake|kuchen|tarte|brownie|muffin/, 350],
  [/müsli/, 250],
  [/quark/, 180],
  [/joghurt/, 180],
  [/pudding|creme|mousse|grütze/, 250],

  // Beilagen
  [/pommes|kroketten|wedges/, 350],
  [/bratkartoffel|röstkartoffel|schwenkkartoffel|rösti/, 220],
  [/püree|kartoffel/, 150],
  [/reis/, 220],
  [/salat/, 150],
  [/gemüse|brokkoli|blumenkohl|romanesco|spinat|karotte|möhre|bohne|erbse|kohl|zucchini|mangold/, 90],
];

function byRules(text) {
  for (const [re, kcal] of RULES) if (re.test(text)) return { hit: true, kcal };
  return { hit: false };
}

/**
 * @param {{name: string, description?: string, priceIntern?: number|null}} dish
 * @returns {number|null} geschätzte kcal (auf 50 gerundet) oder null, wenn nicht sinnvoll schätzbar
 */
export function estimateKcal({ name, description = '', priceIntern = null }) {
  const n = (name || '').toLowerCase();
  let r = byRules(n);
  if (!r.hit) r = byRules(`${n} | ${(description || '').toLowerCase()}`);
  let kcal;
  if (r.hit) kcal = r.kcal;
  else if (typeof priceIntern === 'number') kcal = priceIntern < 1.5 ? 150 : priceIntern < 3.2 ? 350 : 650;
  else kcal = null;
  return kcal == null ? null : Math.round(kcal / 50) * 50;
}
