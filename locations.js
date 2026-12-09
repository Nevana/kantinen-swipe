// Standorte der Kantinen. Jeder Standort hat eigene Restaurants (id + screenId aus der Upstream-API:
// Restaurant/v1/restaurants bzw. DigitalSignage/v1/screen/<screenId>/article). Neuen Standort hier eintragen,
// in public/app.js (LOCATIONS) und public/nearby.js (NEARBY_ORTE) ergänzen. Ohne Dependencies, damit server.js und build-static.js sie teilen.
// `priceExternLevel`: Preisstufe für den externen Preis (Standard: „Intern zuzüglich 100% Aufschlag Absolut“). Die „absoluten“ Stufen sind je
// Standort belegt: In Düsseldorf liefert die 100-%-Stufe nur den internen Preis, dort gilt „Intern zuzüglich 67% Aufschlag absolut“.
// `dishFromDescription`: Der Artikelname ist nur der Kassen-Slot („Kochstudio Mittwoch KW50“), das Gericht steht in guestDescription.
export const LOCATIONS = [
  {
    id: 'ffm',
    name: 'Frankfurt',
    restaurants: [
      { id: 'DE3B1998-C11A-47BF-9FFB-5BA5329DB44C', screenId: 57, name: 'Frankfurt Betriebsrestaurant', short: 'Betriebsrestaurant' },
      { id: '97F044E4-1472-4868-BB7A-8C7E832998BF', screenId: 67, name: 'Frankfurt Pavillon', short: 'Pavillon' },
      { id: '3BD2154E-4F22-4909-954D-11DDE5277541', screenId: 66, name: 'Frankfurt Campus Bistro', short: 'Campus Bistro' },
    ],
  },
  {
    id: 'dus',
    name: 'Düsseldorf',
    restaurants: [
      { id: 'E280A2C4-8E36-4E5F-9273-52662C22DD7A', screenId: 8, name: 'Düsseldorf Betriebsrestaurant', short: 'Betriebsrestaurant', dishFromDescription: true, priceExternLevel: '46483977-5647-4cdc-bd23-d6b134f1972e' },
    ],
  },
  {
    id: 'han',
    name: 'Hannover',
    restaurants: [
      { id: 'DAF84CBA-1FE9-4EF1-9C89-F4B47B3BBC71', screenId: 58, name: 'Hannover Betriebsrestaurant', short: 'Betriebsrestaurant', dishFromDescription: true },
    ],
  },
];
export const DEFAULT_LOCATION = 'ffm';
