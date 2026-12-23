// Eindeutige App-Kennung. GitHub Pages teilt localStorage und Cache Storage zwischen allen Projekten
// derselben Domain (nutzer.github.io). Darum tragen ALLE Schlüssel/Cache-Namen dieses Präfix.
// (sw.js und manifest.json enthalten dieselbe Kennung.)
export const APP_ID = 'oefenen-nl-k7q2m9';
export const STATE_KEY = APP_ID + ':state';
export const LEGACY_KEYS = ['oefenen:v1'];
export const SCHEMA = 2;
