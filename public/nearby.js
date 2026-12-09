// Vorschläge für den Fall, dass in den Kantinen nichts Passendes dabei war.
// Bewusst keine festen Adressen oder Entfernungen: jeder Eintrag öffnet eine Kartensuche rund um den Platz der Republik,
// so bleiben Öffnungszeiten und Lage immer aktuell. Neue Vorschläge einfach hier ergänzen.
// Ort der Kartensuche je Standort. Die konkreten Läden unten (`lokale`) gelten nur für Frankfurt.
// Für Düsseldorf ist bewusst nur die Stadt eingetragen, solange keine genaue Adresse gepflegt ist.
export const NEARBY_ORTE = { ffm: 'Platz der Republik, Frankfurt am Main', dus: 'Düsseldorf' };
export const NEARBY_ORT = NEARBY_ORTE.ffm;

// `lokale` sind konkrete Läden innerhalb der Kategorie, sichtbar nach dem Aufklappen. Jeder Laden ist ein direkter Link auf Google Maps
// (Suche nach Name + Adresse, sonst + Ort). `hinweis` nur mit belegter Angabe, Entfernungen sind nicht gemessen.
export const NEARBY = [
  {
    icon: '🍜', name: 'Asiatisch', art: 'Nudeln, Bowls, Wok', suche: 'Asiatisches Restaurant',
    lokale: [
      { name: "Aunty Zhong's", hinweis: 'Handgemachte chinesische Nudeln, ca. 3 Min. zu Fuß' },
      { name: 'Mia Nudelhaus' },
      { name: 'Ortison' },
    ],
  },
  { icon: '🥙', name: 'Döner Kebab', art: 'Orientalisch', suche: 'Döner Kebab', lokale: [{ name: 'The Different Kebab', adresse: 'Mainzer Landstr. 127', hinweis: 'Mainzer Landstr. 127, Döner mit vielen frischen Kräutern' }] },
  { icon: '🍕', name: 'Pizza', art: 'Italienisch', suche: 'Pizzeria', lokale: [{ name: 'Lella Mozzarella 2', adresse: 'Mainzer Landstr. 78', hinweis: 'Mainzer Landstr. 78' }] },
  { icon: '🍣', name: 'Sushi', art: 'Japanisch', suche: 'Sushi', lokale: [{ name: 'Namiya Sushi & Bar', adresse: 'Esslinger Str. 8', hinweis: 'Esslinger Str. 8, kleiner Laden, 11–15 und 17–22 Uhr' }] },
  { icon: '🍔', name: 'Burger', art: 'Deftig', suche: 'Burger', lokale: [{ name: 'Broskiburger', adresse: 'Münchener Str. 43', hinweis: 'Smash Burger (halal), Münchener Str. 43, ca. 9 Min. zu Fuß' }] },
  { icon: '🥗', name: 'Salat & Bowls', art: 'Leicht', suche: 'Salat Bowl', lokale: [{ name: 'beets&roots', adresse: 'Mainzer Landstr. 129', hinweis: 'Mainzer Landstr. 129, mittags bis 14:30 Uhr, abends ab 17 Uhr' }] },
  { icon: '🥪', name: 'Bäcker & Snack', art: 'Brötchen, Snacks', suche: 'Bäckerei Snack', lokale: [{ name: 'Wiener Feinbäcker Heberer', adresse: 'Düsseldorfer Str. 19–23', hinweis: 'Düsseldorfer Str. 19–23, belegte Brötchen, bis 17 Uhr' }] },
];

// Vorschläge für einen Standort: nur in Frankfurt mit konkreten Läden, sonst nur die Kategorien mit Kartensuche.
export function nearbyFor(loc) {
  return loc === 'ffm' ? NEARBY : NEARBY.map(({ lokale, ...rest }) => rest);
}

const ortOf = (loc) => NEARBY_ORTE[loc] || NEARBY_ORTE.ffm;
const maps = (q) => 'https://www.google.com/maps/search/' + encodeURIComponent(q);

// Kategorie: allgemeine Suche rund um den Platz der Republik.
export function nearbyUrl(eintrag, loc = 'ffm') {
  return maps(`${eintrag.suche} ${ortOf(loc)}`);
}

// Einzelner Laden: direkt nach Name und Adresse (oder Ort) suchen.
export function lokalUrl(lokal, loc = 'ffm') {
  return maps(`${lokal.name} ${lokal.adresse ? lokal.adresse + ', Frankfurt am Main' : ortOf(loc)}`);
}
