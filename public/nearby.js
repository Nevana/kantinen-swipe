// Vorschläge für den Fall, dass in den Kantinen nichts Passendes dabei war.
// Bewusst keine festen Adressen oder Entfernungen: jeder Eintrag öffnet eine Kartensuche rund um den Platz der Republik,
// so bleiben Öffnungszeiten und Lage immer aktuell. Neue Vorschläge einfach hier ergänzen.
export const NEARBY_ORT = 'Platz der Republik, Frankfurt am Main';

// `lokale` sind konkrete Läden innerhalb der Kategorie, sichtbar nach dem Aufklappen. `hinweis` nur mit Angabe aus einer Quelle (Straße, Lage). Entfernungen sind nicht gemessen. Ohne belegten Laden bleibt nur der Kartenlink.
export const NEARBY = [
  { icon: '🍜', name: 'Asiatisch', art: 'Asiatische Nudeln, Bowls, Wok', suche: 'Asiatisches Restaurant', lokale: [{ name: 'Mia Nudelhaus' }, { name: 'Ortison' }] },
  { icon: '🥙', name: 'Döner Kebab', art: 'Döner & Orientalisch', suche: 'Döner Kebab', lokale: [{ name: 'Metropol Kebap Haus', hinweis: 'Düsseldorfer Str. 19–23, laut Quelle am Platz der Republik' }] },
  { icon: '🍕', name: 'Pizza', art: 'Italienisch', suche: 'Pizzeria', lokale: [{ name: 'Lella Mozzarella 2', hinweis: 'Mainzer Landstr. 78, laut Quelle am Platz der Republik' }] },
  { icon: '🍣', name: 'Sushi', art: 'Japanisch', suche: 'Sushi', lokale: [{ name: 'Yaomi', hinweis: 'Mainzer Landstr. 73, an der Kreuzung Platz der Republik' }] },
  { icon: '🍔', name: 'Burger', art: 'Schnell & deftig', suche: 'Burger' },
  { icon: '🥗', name: 'Salat & Bowls', art: 'Leicht & frisch', suche: 'Salat Bowl' },
  { icon: '🥪', name: 'Bäcker & Snack', art: 'Belegte Brötchen, Kleinigkeiten', suche: 'Bäckerei Snack' },
];

export function nearbyUrl(eintrag) {
  return 'https://www.google.com/maps/search/' + encodeURIComponent(`${eintrag.suche} ${NEARBY_ORT}`);
}
