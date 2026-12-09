// Ernährungsform eines Gerichts: 'vegan' | 'vegetarisch' | 'fisch' | 'fleisch'.
// Die Kantine liefert nur die Labels „Vegan“ und „Vegetarisch“, und auch die lückenhaft.
// Reihenfolge:
//   1. Label der Kantine (verlässlichste Quelle)
//   2. „vegan“/„veggie“ im Namen (z. B. „Vegane Currywurst“ – sonst würde „wurst“ greifen)
//   3. Fleisch-Stichwort in Name oder Beschreibung → fleisch
//   4. Fisch-Stichwort oder Allergen Fisch/Krebstiere/Weichtiere → fisch
//   5. nichts gefunden → vermutlich vegetarisch (dietGuess = true)
// Gibt { diet, dietGuess } zurück. dietGuess = true heißt: nicht von der Kantine bestätigt.

const MEAT = new RegExp(
  [
    'rind(?!e\\b)', 'schwein', 'kalb', '\\blamm', 'hähnchen', 'haehnchen', '\\bhuhn', 'hühner', 'chicken',
    '\\bpute', 'puten', 'geflügel', '\\bente', '\\bgans', 'hirsch', '\\breh\\b', 'beef', 'pork',
    'bacon', 'speck', 'schinken', 'salami', 'wurst', 'würst', 'pastrami', '\\bhack', 'bolognese',
    'fleisch(?!los)', 'spanferkel', 'kassler', 'leberkäs', '\\bleber', 'gyros', 'döner',
    'kebab', 'frikassee', 'maultasche', 'nugget', 'meatball', 'frikadelle', 'bulette',
    'steak', 'rostbraten', 'prosciutto', 'chorizo', 'serrano', 'merguez', 'cevapcici',
    'carne',
    // Gerichtsnamen ohne Tier im Wort. Zusammensetzungen mit Gemüse davor (Sellerieschnitzel, Pilzragout,
    // Linsengulasch, Kohlrouladen) bleiben vegetarisch: deshalb nur am Wortanfang.
    '(?<![\\w-])schnitzel', 'jägerschnitzel', 'zigeunerschnitzel', 'paprikaschnitzel', 'rahmschnitzel',
    'cordon bleu', 'gordon bleu', '(?<![\\w-])gulasch', 'goulash', '(?<![\\w-])rouladen?\\b',
    '(?<![\\w-])braten', 'sauerbraten', '\\bhaxe', 'eisbein', '(?<![\\w-])ragout', '(?<![\\w-])geschnetzelt',
    'klopse', '\\bribs', 'hot ?dog', 'mortadella', 'lyoner', 'tafelspitz', 'ochsen', 'kotelett', 'zunge',
    'hühnchen', 'poulet', 'carbonara', 'hawaii', 'kaninchen', 'entrecote', 'hamburger', 'cheeseburger',
  ].join('|'),
  'i'
);

const FISH = new RegExp(
  [
    'fisch', '\\bfish', 'lachs', 'salmon', 'zander', 'barsch', 'forelle', 'kabeljau', 'tuna',
    'garnele', 'shrimp', 'scampi', 'krabbe', 'gamba', 'calamar', 'muschel', 'hering',
    'matjes', 'sardell', 'sardine', 'makrele', 'dorade', 'pangasius', 'seehecht', 'scholle', 'hummer',
    'pulpo', 'sushi', '\\bwels\\b', 'karpfen', '\\bhecht', '\\baal\\b', 'tonno', 'kalmar', 'oktopus',
    'surimi', 'anchovi', 'meeresfrücht', 'seafood', 'tilapia', 'saibling', 'heilbutt',
  ].join('|'),
  'i'
);

const VEG_NAME = /\bvegan|veggie|vegetarisch|fleischlos|plant[- ]?based/i;
const SEAFOOD_ALLERGENS = new Set(['Fisch', 'Krebstiere', 'Weichtiere']);

export function classifyDiet({ name = '', description = '', labels = [], allergens = [] }) {
  if (labels.includes('Vegan')) return { diet: 'vegan', dietGuess: false };
  if (labels.includes('Vegetarisch')) return { diet: 'vegetarisch', dietGuess: false };
  const text = `${name} ${description}`;
  if (VEG_NAME.test(name)) return { diet: /\bvegan/i.test(name) ? 'vegan' : 'vegetarisch', dietGuess: false };
  if (MEAT.test(text)) return { diet: 'fleisch', dietGuess: false };
  if (FISH.test(text) || allergens.some((a) => SEAFOOD_ALLERGENS.has(a.name))) return { diet: 'fisch', dietGuess: false };
  return { diet: 'vegetarisch', dietGuess: true };
}
