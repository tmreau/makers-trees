import { SUPABASE_URL, SUPABASE_ANON_KEY, TEST_PHASE, OPEN_AT, REVEAL_AT, now, setSchedule } from "./config.js";

export const configured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

const MESSAGES = {
  ALREADY_PLAYED: "Cette adresse a déjà joué : un seul essai par personne 🎅",
  GAME_CLOSED: "Le jeu est terminé, les réponses sont publiées !",
  INVALID_EMAIL: "Entre ton adresse e-mail @make.org.",
  INVALID_GUESSES: "Réponses invalides.",
  INVALID_VOTE: "Vote invalide.",
  NOT_OPEN: "Le jeu ouvre à 14h, encore un peu de patience !",
  NOT_YET: "Patience… les réponses arrivent à 17h !",
};

async function rpc(fn, body = {}) {
  if (!configured) throw new Error("Backend pas encore configuré.");
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const raw = (data && data.message) || `Erreur ${res.status}`;
    const code = Object.keys(MESSAGES).find((k) => raw.includes(k));
    const err = new Error(code ? MESSAGES[code] : raw);
    err.code = code;
    throw err;
  }
  return data;
}

const fail = (code) => { const e = new Error(MESSAGES[code]); e.code = code; throw e; };

// ── Backend simulé pour le mode test (localStorage, réponses tirées au hasard) ──
async function testDb() {
  const data = await loadData();
  const sig = data.trees.map((t) => t.id).join(",");
  const saved = JSON.parse(localStorage.getItem("makers-trees:test-db") || "null");
  if (saved && saved.sig === sig) return saved;   // sapins modifiés -> on régénère
  const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const makers = shuffle(data.makers);
  const answers = Object.fromEntries(data.trees.map((t, i) => [t.id, makers[i]]));
  const score = (g) => Object.entries(answers).filter(([k, v]) => g[k] === v).length;
  const bots = ["Père Noël", "Rudolph Renne", "Mère Noël"].map((player, i) => {
    const g = Object.fromEntries(data.trees.map((t, j) => [t.id, shuffle(data.makers)[j]]));
    if (i === 0) Object.assign(g, answers); // le Père Noël sait tout
    return { player, email: `bot${i}@make.org`, score: score(g), total: data.trees.length,
      created_at: new Date(OPEN_AT.getTime() + (i + 1) * 7 * 60_000).toISOString() };
  });
  const db = { sig, answers, submissions: bots };
  localStorage.setItem("makers-trees:test-db", JSON.stringify(db));
  return db;
}
const saveDb = (db) => localStorage.setItem("makers-trees:test-db", JSON.stringify(db));

const mock = {
  async submit(email, guesses) {
    const t = now(); if (t < OPEN_AT) fail("NOT_OPEN"); if (t >= REVEAL_AT) fail("GAME_CLOSED");
    const e = String(email || "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._%+-]*@make\.org$/.test(e)) fail("INVALID_EMAIL");
    const db = await testDb();
    if (db.submissions.some((s) => s.email === e)) fail("ALREADY_PLAYED");
    const player = e.split("@")[0].replace(/[._+%]+/g, " ").trim().replace(/(^|[ -])(\p{L})/gu, (m, p, l) => p + l.toUpperCase());
    const score = Object.entries(db.answers).filter(([k, v]) => guesses[k] === v).length;
    db.submissions.push({ player, email: e, score, total: Object.keys(db.answers).length, created_at: new Date(t).toISOString() });
    saveDb(db);
    return { player };
  },
  async leaderboard() {
    const db = await testDb(); const revealed = now() >= REVEAL_AT;
    return [...db.submissions]
      .sort((a, b) => (revealed ? b.score - a.score : 0) || a.created_at.localeCompare(b.created_at))
      .map((s) => ({ player: s.player, score: revealed ? s.score : null, total: revealed ? s.total : null, created_at: s.created_at }));
  },
  async answers() {
    if (now() < REVEAL_AT) fail("NOT_YET");
    const db = await testDb();
    return Object.entries(db.answers).map(([tree_id, maker]) => ({ tree_id, maker }));
  },
};

export const submitGuesses = (email, guesses) =>
  TEST_PHASE ? mock.submit(email, guesses) : rpc("submit_guesses", { p_email: email, p_guesses: guesses });
export const getLeaderboard = () => (TEST_PHASE ? mock.leaderboard() : rpc("get_leaderboard"));
export const getAnswers = () => (TEST_PHASE ? mock.answers() : rpc("get_answers"));

// Met à jour OPEN_AT / REVEAL_AT depuis la base (garde 14h/17h si indisponible ; ignoré en mode test)
export async function loadSchedule() {
  if (TEST_PHASE) return;
  try {
    const s = await rpc("get_schedule");
    setSchedule(new Date(s.open_at), new Date(s.reveal_at));
  } catch { /* on garde les horaires par défaut */ }
}

// ── TreeMatch ──
const TM_KEY = "makers-trees:test-treematch";
const tmDb = () => JSON.parse(localStorage.getItem(TM_KEY) || '{"votes":{}}');
const tmMock = {
  async vote(email, treeId, winner) {
    const e = String(email || "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._%+-]*@make\.org$/.test(e)) fail("INVALID_EMAIL");
    const db = tmDb(); db.votes[e] ??= {};
    const recorded = !(treeId in db.votes[e]);
    if (recorded) db.votes[e][treeId] = winner;
    localStorage.setItem(TM_KEY, JSON.stringify(db));
    return { recorded };
  },
  async myVotes(email) {
    const v = tmDb().votes[String(email || "").trim().toLowerCase()] || {};
    return Object.entries(v).map(([tree_id, winner]) => ({ tree_id, winner }));
  },
  async results() {
    // vos votes + 7 votants fictifs
    const data = await loadData(); const db = tmDb();
    const voters = Object.keys(db.votes).length + 7;
    const duels = data.trees.map((t, i) => {
      const fake = (i * 37 + 11) % 8; let challenger = fake, tree = 7 - fake;
      for (const v of Object.values(db.votes)) { if (v[t.id] === "challenger") challenger++; if (v[t.id] === "tree") tree++; }
      return { tree_id: t.id, challenger, tree };
    });
    return { voters, duels };
  },
};
export const tmVote = (email, treeId, winner) =>
  TEST_PHASE ? tmMock.vote(email, treeId, winner) : rpc("treematch_vote", { p_email: email, p_tree_id: treeId, p_winner: winner });
export const tmMyVotes = (email) => (TEST_PHASE ? tmMock.myVotes(email) : rpc("treematch_my_votes", { p_email: email }));
export const tmResults = () => (TEST_PHASE ? tmMock.results() : rpc("treematch_results"));
export async function loadTreematch() {
  const res = await fetch(new URL("../data/treematch.json", import.meta.url), { cache: "no-store" });
  return res.json();
}

export async function loadData() {
  const res = await fetch(new URL("../data/trees.json", import.meta.url), { cache: "no-store" });
  return res.json();
}
