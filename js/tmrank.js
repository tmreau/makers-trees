import { esc } from "./common.js";

// Classement TreeMatch : % de duels gagnés contre le challenger, puis nombre de votes ; sans vote en dernier.
// Le challenger est inséré comme référence entre les sapins qui le battent (> 50 %) et les autres.
export function tmRanking(trees, duels) {
  const byId = Object.fromEntries(duels.map((d) => [d.tree_id, d]));
  const items = trees.map((t, i) => {
    const d = byId[t.id] || { challenger: 0, tree: 0 };
    const tot = +d.challenger + +d.tree;
    return { t, i, tot, win: +d.tree, pct: tot ? (d.tree / tot) * 100 : null };
  });
  const ranked = items.filter((x) => x.tot).sort((a, b) => b.pct - a.pct || b.tot - a.tot).concat(items.filter((x) => !x.tot));
  const above = ranked.filter((x) => x.tot && x.pct > 50).length;
  const rows = []; let rank = 0;
  ranked.forEach((x, k) => { if (k === above) rows.push({ ref: true, rank: ++rank }); rows.push({ ...x, rank: ++rank }); });
  if (above === ranked.length) rows.push({ ref: true, rank: ++rank });
  return { rows, challengerWins: items.filter((x) => x.tot && x.pct < 50).length };
}

export function tmRankingHtml(rows, { ch, names = {}, prefix = "" }) {
  return rows.map((x) => {
    if (x.ref) return `<div class="tm-rank ref"><span class="tm-n">${x.rank}</span><img src="${prefix}${esc(ch.image)}" alt="">
        <div><b>🎅 Sapin de ${esc(ch.name)}</b> <span class="muted">— la référence</span><br>
        <span class="muted">au-dessus : les sapins préférés au sien · en dessous : ceux qu'il bat</span></div></div>`;
    const pct = x.pct === null ? null : Math.round(x.pct);
    const tag = x.pct === null ? "pas encore de vote" : x.pct > 50 ? `plus beau que ${esc(ch.name)}` : x.pct < 50 ? `battu par ${esc(ch.name)}` : `à égalité avec ${esc(ch.name)}`;
    const label = names[x.t.id] ? `${esc(names[x.t.id])} <span class="muted">#${x.i + 1}</span>` : `Sapin #${x.i + 1}`;
    return `<div class="tm-rank ${x.pct > 50 ? "up" : ""}"><span class="tm-n">${x.rank}</span><img src="${prefix}${esc(x.t.image)}" alt="">
        <div><b>${label}</b><div class="tm-split"><i style="width:${pct ?? 0}%"></i></div>
        <span class="muted">${pct === null ? "" : `bat ${esc(ch.name)} dans ${pct} % des votes (${x.win}/${x.tot}) · `}${tag}</span></div></div>`;
  }).join("");
}
