import { loadData, submitGuesses, configured, loadSchedule } from "./api.js";
import { REVEAL_AT, OPEN_AT, now } from "./config.js";
import { $, esc, snow, formatCountdown, PLAYED_KEY, prizesHtml, goPhase, openLightbox } from "./common.js";

snow();
const app = $("#app");

const played = JSON.parse(localStorage.getItem(PLAYED_KEY) || "null");
const [data] = await Promise.all([loadData(), loadSchedule()]);
const assign = {}; // treeId -> maker
let selected = null; // maker étiquette sélectionnée

if (now() >= REVEAL_AT.getTime()) {
  app.innerHTML = `<div class="panel notice"><p>⏰ Le jeu est terminé !</p>
    <p><a href="answers.html">Voir les réponses</a> · <a href="leaderboard.html">Voir le classement</a></p></div>`;
} else if (!data.open) {
  app.innerHTML = `<div class="panel notice"><p>🎄 Les sapins arrivent… le jeu ouvre très bientôt !</p>
    <p>Reviens dans quelques minutes.</p></div>`;
} else if (played) {
  showResult(played);
} else if (now() < OPEN_AT.getTime()) {
  const tick = () => {
    const left = OPEN_AT - now();
    if (left <= 0) return goPhase("play");
    app.innerHTML = `<div class="panel"><p class="notice">🎄 ${data.trees.length} sapins t'attendent… le jeu ouvre à <b>14h</b> dans</p>
      <div class="countdown">${formatCountdown(left)}</div></div>${prizesHtml()}`;
  };
  tick(); setInterval(tick, 1000);
} else {
  render();
}

function render() {
  const used = new Set(Object.values(assign));
  const done = Object.keys(assign).length;
  const total = data.trees.length;

  app.innerHTML = `
    ${configured ? "" : `<div class="panel notice error">⚙️ Le jeu n'est pas encore ouvert (backend en cours de configuration).</div>`}
    <div class="labels">
      <div class="hint">Touche une étiquette, puis touche le sapin correspondant (ou glisse-dépose). 🔍 pour voir un sapin en grand.</div>
      ${data.makers.map((m) => `<button class="tag ${used.has(m) ? "used" : ""} ${selected === m ? "selected" : ""}"
        draggable="true" data-maker="${esc(m)}">${esc(m)}</button>`).join("")}
    </div>
    <div class="grid">
      ${data.trees.map((t, i) => `
        <div class="tree" data-tree="${esc(t.id)}">
          <div class="pic"><img src="${esc(t.image)}" alt="Sapin n°${i + 1}" loading="lazy">
            <button type="button" class="zoom" data-zoom="${i}" aria-label="Voir le sapin n°${i + 1} en grand">🔍</button></div>
          <div class="meta">
            <span class="num">#${i + 1}</span>
            ${assign[t.id]
              ? `<button class="tag" data-remove="${esc(t.id)}">${esc(assign[t.id])}</button>`
              : `<span class="slot">${selected ? "👉 coller ici" : "à étiqueter"}</span>`}
          </div>
        </div>`).join("")}
    </div>
    <form class="submit-bar" id="form">
      <span class="progress">${done}/${total} sapins étiquetés</span>
      <input type="email" id="name" placeholder="prenom.nom@make.org" maxlength="80" required autocomplete="email"
        pattern="[^@\\s]+@[Mm][Aa][Kk][Ee]\\.[Oo][Rr][Gg]\\s*" title="Ton adresse @make.org">
      <button class="primary" ${done < total || !configured ? "disabled" : ""}>Valider mes réponses 🎁</button>
      <span class="error" id="err"></span>
    </form>
    ${prizesHtml()}`;

  const name = $("#name");
  name.value = sessionStorage.getItem("mt:email") || "";
  name.addEventListener("input", () => sessionStorage.setItem("mt:email", name.value));

  app.querySelectorAll(".labels .tag").forEach((b) => {
    b.onclick = () => { selected = selected === b.dataset.maker ? null : b.dataset.maker; render(); };
    b.ondragstart = (e) => e.dataTransfer.setData("text/plain", b.dataset.maker);
  });
  app.querySelectorAll("[data-remove]").forEach((b) => {
    b.onclick = (e) => { e.stopPropagation(); delete assign[b.dataset.remove]; render(); };
  });
  app.querySelectorAll(".tree").forEach((el) => {
    el.onclick = (e) => {
      const zoom = e.target.closest(".zoom");
      if (selected && !zoom) return place(el.dataset.tree, selected);
      if (zoom || e.target.tagName === "IMG") openTree([...app.querySelectorAll(".tree")].indexOf(el));
    };
    el.ondragover = (e) => { e.preventDefault(); el.classList.add("drop"); };
    el.ondragleave = () => el.classList.remove("drop");
    el.ondrop = (e) => { e.preventDefault(); place(el.dataset.tree, e.dataTransfer.getData("text/plain")); };
  });
  $("#form").onsubmit = onSubmit;
}

// Grande photo + étiquetage direct depuis la visionneuse
function openTree(index) {
  const items = data.trees.map((t, i) => ({ src: t.image, caption: `Sapin #${i + 1}` }));
  openLightbox(items, index, {
    extra: (i) => {
      const id = data.trees[i].id;
      return data.makers.map((m) => `<button class="tag ${assign[id] === m ? "current" : ""} ${assign[id] !== m && Object.values(assign).includes(m) ? "used" : ""}"
        data-lb-maker="${esc(m)}">${esc(m)}</button>`).join("");
    },
    onClick: (e, i, refresh) => {
      const b = e.target.closest("[data-lb-maker]"); if (!b) return;
      const id = data.trees[i].id, m = b.dataset.lbMaker;
      if (assign[id] === m) delete assign[id];
      else { for (const [t, v] of Object.entries(assign)) if (v === m) delete assign[t]; assign[id] = m; }
      selected = null;
      refresh();
    },
    onClose: () => render(),
  });
}

function place(treeId, maker) {
  // Une étiquette = un seul sapin : on la retire d'un éventuel autre sapin
  for (const [t, m] of Object.entries(assign)) if (m === maker) delete assign[t];
  assign[treeId] = maker;
  selected = null;
  render();
}

async function onSubmit(e) {
  e.preventDefault();
  const email = $("#name").value.trim().toLowerCase();
  const btn = e.target.querySelector("button");
  if (!confirm(`Valider pour ${email} ? Tu n'auras qu'un seul essai.`)) return;
  btn.disabled = true;
  try {
    const res = await submitGuesses(email, assign);
    const record = { name: res.player, player: res.player };
    localStorage.setItem("makers-trees:email", email);
    localStorage.setItem(PLAYED_KEY, JSON.stringify(record));
    showResult(record);
  } catch (err) {
    $("#err").textContent = err.message;
    if (err.code === "ALREADY_PLAYED") localStorage.setItem(PLAYED_KEY, JSON.stringify({ name: email }));
    btn.disabled = false;
  }
}

function showResult(r) {
  app.innerHTML = `<div class="panel result">
    ${r.player
      ? `<p>Merci ${esc(r.player)} !</p><p><strong>Réponses enregistrées ✅</strong></p>`
      : `<p>Tu as déjà joué 🎅</p>`}
    <p>Ton score, le classement et les bonnes réponses seront dévoilés à <b>17h</b>.</p>
    <p><a href="leaderboard.html">Voir le classement</a> · <a href="answers.html">Réponses (17h)</a></p>
  </div>${prizesHtml()}`;
}
