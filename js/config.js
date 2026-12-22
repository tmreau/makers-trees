// Configuration publique (la clé "anon" Supabase est faite pour être exposée :
// elle ne donne accès qu'aux 3 fonctions autorisées dans supabase/schema.sql).
export const SUPABASE_URL = "https://mwlwyxfcnnxphlyzbfqv.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_HUGd7j2aOQSZTKK6R-wcRQ_yWjpzVTi";

// Doit correspondre à open_at() dans schema.sql (14h heure de Paris)
export let OPEN_AT = new Date("2026-12-22T14:00:00+01:00");

// Doit correspondre à reveal_at() dans schema.sql (17h heure de Paris)
export let REVEAL_AT = new Date("2026-12-22T17:00:00+01:00");

// Horaires lus depuis la base (get_schedule) : la révélation peut être avancée par l'organisateur
export function setSchedule(openAt, revealAt) {
  if (!isNaN(openAt)) OPEN_AT = openAt;
  if (!isNaN(revealAt)) REVEAL_AT = revealAt;
}

// ── Mode test (?test=before|play|after) : aucune donnée réelle, horloge simulée ──
const params = new URLSearchParams(location.search);
export const TEST_PHASE = ["before", "play", "after"].includes(params.get("test")) ? params.get("test") : null;
const target = TEST_PHASE && {
  before: OPEN_AT.getTime() - 15_000,         // 15 s avant l'ouverture : on voit le jeu s'ouvrir tout seul
  play: OPEN_AT.getTime() + 30 * 60_000,      // 14h30
  after: REVEAL_AT.getTime() + 5 * 60_000,    // 17h05
}[TEST_PHASE];
const offset = TEST_PHASE ? target - Date.now() : 0;
export const now = () => Date.now() + offset;
