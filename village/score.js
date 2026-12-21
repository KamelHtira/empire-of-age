'use strict';
// Part of the game (game.html): a score for every player, shown at the right.
// Four parts, like in the old strategy games:
//   Economy    what your people gathered, farmed and mined
//   Military   enemy units killed and buildings knocked down, plus the army you still have
//   Technology the upgrades you bought and the ages you reached
//   Society    the buildings you have finished (a bigger town is worth more)
// The counters (gathered / killed / knocked down) are kept by the host and sent with the game state.
// Everything else is worked out from what is on the map, so guests and the host always agree.
(() => {
  const PARTS = [['economy', 'Economy', 'E'], ['military', 'Military', 'M'], ['tech', 'Technology', 'T'], ['society', 'Society', 'S']];
  const AGE_POINTS = 120;

  function scoreOf(player) {
    const t = player.tally;
    let army = 0, town = 0, tech = 0;
    for (const u of units) if (u.owner === player && u.damage && u.type !== 'villager') army += worth(u.type);
    for (const b of buildings) if (b.owner === player && b.progress >= 1) town += worth(b.type);
    for (const key of player.upgrades) tech += worth(key);
    const parts = {
      economy: t.earned / 5,
      military: (t.slain + t.razed) / 4 + army / 10,
      tech: tech / 4 + (player.age - 1) * AGE_POINTS,
      society: town / 5,
    };
    for (const key in parts) parts[key] = Math.round(parts[key]);
    return { ...parts, total: parts.economy + parts.military + parts.tech + parts.society };
  }

  const panel = document.createElement('div');
  panel.id = 'scores';
  panel.title = 'Score: tap to see the four parts';
  panel.hidden = true;
  document.body.append(panel);
  let detail = false;
  panel.addEventListener('click', () => { detail = !detail; draw(); });

  const style = document.createElement('style');
  style.textContent = `
    #scores { position: fixed; right: 10px; top: calc(224px + min(220px, 30vw)); min-width: 150px; padding: 5px 8px; cursor: pointer; user-select: none;
      color: #fff4df; background: rgba(60, 36, 14, .88); border: 2px solid #35200d; border-radius: 6px; font-size: 12px; line-height: 1.5; z-index: 5; }
    #scores .head { display: flex; justify-content: space-between; color: #e8cf9c; font-size: 10px; letter-spacing: .06em; text-transform: uppercase; }
    #scores .row { display: grid; grid-template-columns: 10px 1fr auto; gap: 6px; align-items: center; }
    #scores .row.mine { font-weight: 700; }
    #scores .row.out { opacity: .5; text-decoration: line-through; }
    #scores .dot { width: 10px; height: 10px; border-radius: 50%; border: 1px solid rgba(0,0,0,.5); }
    #scores .total { text-align: right; font-variant-numeric: tabular-nums; }
    #scores .parts { grid-column: 2 / 4; display: flex; gap: 8px; justify-content: space-between; font-size: 10px; color: #e8cf9c; font-variant-numeric: tabular-nums; }
    body.gallery #scores, body.lab #scores { display: none !important; }
  `;
  document.head.append(style);

  function draw() {
    if (!started || !players.length || document.body.classList.contains('gallery') || document.body.classList.contains('lab')) { panel.hidden = true; return; }
    panel.hidden = false;
    const rows = players.map(p => ({ p, s: scoreOf(p) })).sort((a, b) => b.s.total - a.s.total);
    panel.innerHTML = '<div class="head"><span>Score</span><span>' + (detail ? 'E · M · T · S' : '') + '</span></div>' + rows.map(({ p, s }) =>
      `<div class="row${p === me ? ' mine' : ''}${p.out ? ' out' : ''}"><span class="dot" style="background:#${p.color.toString(16).padStart(6, '0')}"></span>` +
      `<span>${p.name}</span><span class="total">${s.total}</span>` +
      (detail ? `<span class="parts">${PARTS.map(([key, name, letter]) => `<span title="${name}">${letter} ${s[key]}</span>`).join('')}</span>` : '') + '</div>').join('');
  }
  setInterval(draw, 500);
  window.scoreOf = scoreOf;
})();
