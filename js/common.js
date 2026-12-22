import { TEST_PHASE } from "./config.js";
export const $ = (sel, el = document) => el.querySelector(sel);

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function snow(n = 40) {
  const box = document.createElement("div");
  box.className = "snow";
  for (let i = 0; i < n; i++) {
    const f = document.createElement("i");
    f.textContent = "❄";
    f.style.left = Math.random() * 100 + "vw";
    f.style.fontSize = 8 + Math.random() * 14 + "px";
    f.style.animationDuration = 6 + Math.random() * 10 + "s";
    f.style.animationDelay = -Math.random() * 16 + "s";
    box.appendChild(f);
  }
  document.body.prepend(box);
}

export function formatCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return [h, m, sec].map((v) => String(v).padStart(2, "0")).join(":");
}

export const PLAYED_KEY = TEST_PHASE ? "makers-trees:test-played" : "makers-trees:played";
export const TEST_DB_KEY = "makers-trees:test-db";

// Passe à la phase suivante : en test on change de phase simulée, sinon on recharge
export function goPhase(phase) {
  if (TEST_PHASE) location.search = "?test=" + phase;
  else location.reload();
}

if (TEST_PHASE) {
  // Garde le mode test en naviguant entre les pages
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href$='.html']");
    if (a) { e.preventDefault(); location.href = a.getAttribute("href") + "?test=" + TEST_PHASE; }
  });
  const labels = { before: "Avant 14h", play: "Jeu ouvert (14h30)", after: "Après 17h" };
  const bar = document.createElement("div");
  bar.className = "testbar";
  bar.innerHTML = `<b>🧪 MODE TEST</b> rien n'est enregistré, réponses tirées au hasard ·
    ${Object.entries(labels).map(([k, v]) => `<button data-phase="${k}" class="${k === TEST_PHASE ? "on" : ""}">${v}</button>`).join("")}
    <button data-reset>↺ Réinitialiser</button>`;
  bar.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.reset !== undefined) { localStorage.removeItem(PLAYED_KEY); localStorage.removeItem(TEST_DB_KEY); location.search = "?test=before"; }
    else goPhase(b.dataset.phase);
  });
  document.body.prepend(bar);
}

export const PRIZES = [
  "Un café avec Thomas au présentiel de Janvier",
  "Un café avec Olivier au présentiel de Janvier",
  "Un café avec Hugo au présentiel de Janvier",
  "Un café avec Paulin au présentiel de Janvier (il est pas au courant)",
];
const MEDALS = ["🥇", "🥈", "🥉", "🏅"];
export const medal = (i) => MEDALS[i] || String(i + 1);
export function prizesHtml() {
  return `<div class="panel prizes"><h2>🎁 Les lots à gagner</h2><ol>
    ${PRIZES.map((p, i) => `<li><span class="medal">${MEDALS[i]}</span> ${esc(p)}</li>`).join("")}</ol></div>`;
}

// ── Visionneuse plein écran ──
// items: [{ src, caption }]; opts.extra(i) -> HTML sous la photo; opts.onClick(event, i, refresh)
export function openLightbox(items, start = 0, opts = {}) {
  let i = start;
  const box = document.createElement("div");
  box.className = "lightbox";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.innerHTML = `
    <button class="lb-close" aria-label="Fermer">✕</button>
    <button class="lb-prev" aria-label="Sapin précédent">‹</button>
    <figure><img alt=""><figcaption></figcaption><div class="lb-extra"></div></figure>
    <button class="lb-next" aria-label="Sapin suivant">›</button>`;
  const img = box.querySelector("img"), cap = box.querySelector("figcaption"), extra = box.querySelector(".lb-extra");
  const show = () => {
    img.src = items[i].src; img.alt = items[i].caption;
    cap.innerHTML = items[i].caption + ` <span class="lb-count">${i + 1}/${items.length}</span>`;
    extra.innerHTML = opts.extra ? opts.extra(i) : "";
  };
  const go = (d) => { i = (i + d + items.length) % items.length; show(); };
  const close = () => { box.remove(); document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; opts.onClose?.(); };
  const onKey = (e) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowLeft") go(-1);
    else if (e.key === "ArrowRight") go(1);
  };
  box.addEventListener("click", (e) => {
    if (e.target === box || e.target.closest(".lb-close")) return close();
    if (e.target.closest(".lb-prev")) return go(-1);
    if (e.target.closest(".lb-next")) return go(1);
    opts.onClick?.(e, i, show);
  });
  let x0 = null;
  box.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  box.addEventListener("touchend", (e) => {
    if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
  });
  document.addEventListener("keydown", onKey);
  document.body.style.overflow = "hidden";
  document.body.appendChild(box);
  show();
  box.querySelector(".lb-close").focus();
}
