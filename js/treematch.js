import { loadData, loadTreematch, tmVote, tmMyVotes, tmResults, getAnswers } from "./api.js";
import { $, esc, snow, openLightbox } from "./common.js";
import { TEST_PHASE } from "./config.js";
import { tmRanking, tmRankingHtml } from "./tmrank.js";

snow();
const app = $("#app");
const EMAIL_KEY = TEST_PHASE ? "makers-trees:test-email" : "makers-trees:email";

const [data, tm] = await Promise.all([loadData(), loadTreematch()]);
const trees = data.trees;               // même ordre et mêmes numéros (#1…#12) que le jeu
const ch = tm.challenger;
let email = localStorage.getItem(EMAIL_KEY) || sessionStorage.getItem("mt:email") || "";
let votes = {};                          // tree_id -> "challenger" | "tree"
let busy = false;

email ? resume() : askEmail();

function askEmail(msg = "") {
  app.innerHTML = `
    <form class="panel tm-start" id="f">
      <img class="tm-hero" src="${esc(ch.image)}" alt="Le sapin de ${esc(ch.name)}">
      <div>
        <h2>${trees.length} duels t'attendent</h2>
        <p>Le sapin de ${esc(ch.name)} contre chacun des sapins du jeu, de #1 à #${trees.length}.
          Un vote par duel et par personne.</p>
        <input type="email" id="email" placeholder="prenom.nom@make.org" maxlength="80" required autocomplete="email"
          value="${esc(email)}" pattern="[^@\\s]+@[Mm][Aa][Kk][Ee]\\.[Oo][Rr][Gg]\\s*" title="Ton adresse @make.org">
        <button class="primary">C'est parti ⚔️</button>
        <p class="error">${esc(msg)}</p>
      </div>
    </form>`;
  $("#f").onsubmit = (e) => {
    e.preventDefault();
    email = $("#email").value.trim().toLowerCase();
    localStorage.setItem(EMAIL_KEY, email);
    resume();
  };
}

async function resume() {
  try {
    votes = Object.fromEntries((await tmMyVotes(email)).map((v) => [v.tree_id, v.winner]));
  } catch (e) {
    return askEmail(e.message);
  }
  next();
}

function next() {
  const i = trees.findIndex((t) => !(t.id in votes));
  if (i === -1) return showResults();
  const t = trees[i];
  app.innerHTML = `
    <div class="panel tm">
      <div class="tm-progress">
        <span>Duel <b>${i + 1}</b> / ${trees.length}</span>
        <div class="bar"><i style="width:${(i / trees.length) * 100}%"></i></div>
        <span class="muted">${esc(email)} · <a href="#" id="switch">changer</a></span>
      </div>
      <h2 class="tm-q">${esc(tm.question)}</h2>
      <p class="notice">Clique sur le sapin que tu trouves le plus beau.</p>
      <div class="tm-duel">
        <button class="tm-card" data-win="challenger">
          <span class="tm-label">🎅 Sapin de ${esc(ch.name)}</span>
          <img src="${esc(ch.image)}" alt="Sapin de ${esc(ch.name)}">
          <span class="tm-cta">C'est le plus beau !</span>
        </button>
        <div class="tm-vs">VS</div>
        <button class="tm-card" data-win="tree">
          <span class="tm-label">🎄 Sapin #${i + 1}</span>
          <img src="${esc(t.image)}" alt="Sapin n°${i + 1}">
          <span class="tm-cta">C'est le plus beau !</span>
        </button>
      </div>
      <p class="notice"><a href="#" id="zoom">🔍 Voir les deux sapins en grand</a> <span class="error" id="err"></span></p>
    </div>`;
  // précharge le duel suivant
  const n = trees[i + 1]; if (n) new Image().src = n.image;

  app.querySelectorAll(".tm-card").forEach((b) => (b.onclick = () => vote(t, b)));
  $("#zoom").onclick = (e) => {
    e.preventDefault();
    openLightbox([{ src: ch.image, caption: `Sapin de ${esc(ch.name)}` }, { src: t.image, caption: `Sapin #${i + 1}` }], 0);
  };
  $("#switch").onclick = (e) => { e.preventDefault(); localStorage.removeItem(EMAIL_KEY); email = ""; askEmail(); };
}

async function vote(t, btn) {
  if (busy) return;
  busy = true;
  btn.classList.add("chosen");
  app.querySelectorAll(".tm-card").forEach((b) => (b.disabled = true));
  try {
    await tmVote(email, t.id, btn.dataset.win);
    votes[t.id] = btn.dataset.win;
    await new Promise((r) => setTimeout(r, 450));   // petit temps pour voir son choix
    next();
  } catch (e) {
    $("#err").textContent = e.message;
    app.querySelectorAll(".tm-card").forEach((b) => (b.disabled = false));
    btn.classList.remove("chosen");
    if (e.code === "INVALID_EMAIL") askEmail(e.message);
  } finally {
    busy = false;
  }
}

async function showResults() {
  const mine = trees.filter((t) => votes[t.id] === "challenger").length;
  app.innerHTML = `<div class="panel result"><p>Merci pour tes votes ! 🎉</p>
      <p>Pour toi, le sapin de ${esc(ch.name)} gagne <strong>${mine} / ${trees.length}</strong> duels.</p></div>
    <div class="panel" id="global"><p class="notice">Chargement des résultats…</p></div>`;
  try {
    const r = await tmResults();
    // Noms des makers seulement une fois les réponses publiques (sinon « Sapin #k »)
    const names = await getAnswers().then((a) => Object.fromEntries(a.map((x) => [x.tree_id, x.maker]))).catch(() => ({}));
    const { rows, challengerWins: pierreWins } = tmRanking(trees, r.duels);
    $("#global").innerHTML = `<h2>🏆 Classement des sapins</h2>
      <p class="notice">${r.voters} votant${r.voters > 1 ? "s" : ""} · basé sur tous les duels contre le sapin de ${esc(ch.name)} ·
        Pierre remporte <b>${pierreWins} duel${pierreWins > 1 ? "s" : ""} sur ${trees.length}</b></p>
      <div class="tm-ranking">${tmRankingHtml(rows, { ch, names })}</div>
      <p class="notice"><a href="#" id="again">↻ Actualiser</a></p>`;
    $("#again").onclick = (e) => { e.preventDefault(); showResults(); };
  } catch (e) {
    $("#global").innerHTML = `<p class="notice error">${esc(e.message)}</p>`;
  }
}
