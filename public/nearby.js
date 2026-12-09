// Vorschläge für den Fall, dass in den Kantinen nichts Passendes dabei war.
// Bewusst keine festen Adressen oder Entfernungen: jeder Eintrag öffnet eine Kartensuche rund um den Platz der Republik,
// so bleiben Öffnungszeiten und Lage immer aktuell. Neue Vorschläge einfach hier ergänzen.
export const NEARBY_ORT = 'Platz der Republik, Frankfurt am Main';

export const NEARBY = [
  { icon: '🍝', name: 'Mia Nudelhaus', art: 'Nudeln & Pasta', suche: 'Mia Nudelhaus' },
  { icon: '🍽️', name: 'Ortison', art: 'Restaurant', suche: 'Ortison' },
  { icon: '🥙', name: 'Döner Kebab', art: 'Döner & Orientalisch', suche: 'Döner Kebab' },
  { icon: '🍕', name: 'Pizza', art: 'Italienisch', suche: 'Pizzeria' },
  { icon: '🍣', name: 'Sushi', art: 'Japanisch', suche: 'Sushi' },
  { icon: '🍜', name: 'Asiatisch', art: 'Bowls, Nudelsuppe, Wok', suche: 'Asiatisches Restaurant' },
  { icon: '🍔', name: 'Burger', art: 'Schnell & deftig', suche: 'Burger' },
  { icon: '🥗', name: 'Salat & Bowls', art: 'Leicht & frisch', suche: 'Salat Bowl' },
  { icon: '🥪', name: 'Bäcker & Snack', art: 'Belegte Brötchen, Kleinigkeiten', suche: 'Bäckerei Snack' },
];

export function nearbyUrl(eintrag) {
  return 'https://www.google.com/maps/search/' + encodeURIComponent(`${eintrag.suche} ${NEARBY_ORT}`);
}
