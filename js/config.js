// Kopiere diese Datei nach js/config.js und trage deine Werte ein.
// Der anon-Key ist öffentlich gedacht – die Sicherheit kommt von Row Level Security (supabase/schema.sql).
// NIEMALS den service_role-Key hier eintragen!
export default {
  SUPABASE_URL: 'https://tghydgltqgekguonxxzo.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_kpOPRqkgZye2Jo_ulB56nw_-Pl1YVNm',

  // Optional (Audio Stufe 2): URL-Vorlage für einen eigenen Neural-TTS-Endpunkt,
  // z. B. 'https://dein-worker.example.workers.dev/tts?lang=nl&text={text}'. {text} wird URL-kodiert ersetzt.
  NEURAL_TTS_URL: '',
};
