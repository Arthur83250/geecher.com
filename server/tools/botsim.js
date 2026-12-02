'use strict';
// Partie simulée entre IA (étape 116) : un humain qui ne fait rien + des IA ; un bilan toutes les 2 min de jeu.
// Usage (depuis server/) :  MIN=12 LEVELS=easy,normal,hard node tools/botsim.js
const { RoomManager } = require('../src/rooms');
const zones = require('../src/abondance/zones.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => ({ readyState: 1, send() {} });
(async () => {
  const MIN = Number(process.env.MIN ?? 12);
  const m = new RoomManager({ placeMs: 50, closeDelayMs: 100, fog: true });
  m.createRoom(fakeWs(), 'Humain', 'abondance');
  const room = [...m.rooms.values()][0];
  const host = room.sortedPlayers()[0];
  const levels = (process.env.LEVELS ?? 'easy,normal,hard').split(',');
  levels.forEach((lv, i) => m.setSlot(room, host, { slot: i + 1, value: lv }));
  m.startGame(room, host);
  await sleep(120);
  const g = room.game;
  let t = g.startAt + 500; const t0 = process.hrtime.bigint(); let tickMs = 0;
  const report = (min) => {
    const rows = room.sortedPlayers().filter((p) => p.bot).map((p) => {
      const e = g.economy[p.id]; const ar = g.armies.filter((a) => a.owner === p.id);
      const st = Object.fromEntries(Object.entries(e.stock).map(([k, v]) => [k, Math.floor(v + e.rates[k] * (t - e.at) / 1000)]));
      return `${p.bot.padEnd(6)} niv ${e.ccLevel - 1} expl ${Object.values(g.exploited).filter((o) => o === p.id).length} prod ${JSON.stringify(e.rates).replace(/"crystal":0|"/g, '')} ouvr ${e.workers} or ${Math.floor(e.gold)} stock ${st.wood}/${st.coal}/${st.oil}/${st.uranium} armées ${ar.length} (${ar.map((a) => (a.kind ?? 'inf')[0] + (a.kind === 'turret' ? 'n' + (a.level ?? 1) : a.men)).join(' ')}) PV ${Math.round(g.hp.centers[p.id] ?? 0)} amél ${(e.upgrades ?? []).length} tours ${(g.towers ?? []).filter((q) => q.owner === p.id).length} mines ${(g.mines ?? []).filter((q) => q.owner === p.id).length}${g.eliminated.includes(p.id) ? ' ÉLIMINÉE' : ''}`;
    });
    console.log(`--- ${min} min${g.eliminated.length ? ' (éliminés : ' + g.eliminated.map((id) => room.players.get(id)?.name).join(', ') + ')' : ''}${g.over ? ' FIN : ' + g.over.winnerName : ''}\n` + rows.join('\n'));
  };
  // HUMAN=actif : l'humain exploite sa zone comme un joueur (une exploitation de plus par minute), sans armée
  const active = process.env.HUMAN === 'actif';
  const hEco = g.economy[host.id];
  for (let s = 1; s <= MIN * 300; s++) {
    if (active && s % 300 === 0 && !g.eliminated.includes(host.id)) {
      Object.assign(hEco, { workers: 1000, stock: { ...hEco.stock, wood: 1e5, coal: 1e5, oil: 1e5 } });
      const C0 = g.zones[host.id];
      const i = g.resources.map((r, k) => [r, k]).filter(([r, k]) => g.exploited[k] === undefined && zones.EXPLOIT[r[0]]).sort((x, y) => Math.hypot(x[0][1] - C0[0], x[0][2] - C0[1]) - Math.hypot(y[0][1] - C0[0], y[0][2] - C0[1]))[0]?.[1];
      if (i !== undefined) m.exploit(room, host, { index: i }, t);
    }
    t += 200; const a = process.hrtime.bigint(); m.tick(t); tickMs += Number(process.hrtime.bigint() - a) / 1e6;
    if (s % 600 === 0) report(s / 300);
  }
  console.log(`temps moyen d'un pas : ${(tickMs / (MIN * 300)).toFixed(2)} ms`);
  m.shutdown(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
