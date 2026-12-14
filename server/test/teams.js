'use strict';

// Dieux-rois (étape 180) — étape 285 : plus d'équipes, chacun pour soi. Dans le salon, chacun choisit SON Dieu-roi (un par
// joueur) ; l'hôte choisit celui de tous ; personne n'est allié au départ ; le dernier joueur debout gagne.
// Usage :  node test/teams.js   (depuis le dossier server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const zones = require('../src/biomes/abondance/zones.js');
const { giveBarracks } = require('./_barracks.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const last = (ws, type) => ws.sent.filter((m) => m.type === type).at(-1);
let n = 0;
async function step(name, fn) { await fn(); n++; console.log('  ok  ' + name); }

(async () => {
  const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, fog: true, instantBuilds: true });
  const a = fakeWs(), b = fakeWs(), c = fakeWs();
  manager.createRoom(a, 'Alice', 'abondance');
  const room = [...manager.rooms.values()][0];
  manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
  manager.joinRoom(c, room.code, 'Cleo', undefined, 'abondance');
  const [pa, pb, pc] = room.sortedPlayers();

  await step('à l\'arrivée : un Dieu-roi libre chacun, annoncé à tous', () => {
    assert.equal(zones.TEAMS.length, 8);
    assert.equal(zones.PLAYABLE_TEAMS.length, 6); // (étape 487 : les autres sont masqués ; étape 489 : + Kleomène ; étape 496 : + Néoptis)
    for (const p of [pa, pb, pc]) assert.ok(zones.PLAYABLE_TEAMS.includes(p.team));
    assert.equal(new Set([pa.team, pb.team, pc.team]).size, 3, 'tous différents');
    assert.equal(pa.toPublic().team, pa.team);
  });

  await step('chacun choisit le sien, s\'il est libre ; l\'hôte choisit celui des autres (IA comprises)', () => {
    const free = () => zones.PLAYABLE_TEAMS.find((x) => ![...room.players.values()].some((p) => p.team === x));
    const f = free();
    assert.ok(manager.setTeam(room, pb, { team: f }).ok);
    assert.equal(pb.team, f);
    assert.ok(a.sent.some((m) => m.type === 'player_updated' && m.player.id === pb.id && m.player.team === f), 'annoncé');
    assert.ok(manager.setTeam(room, pb, { team: pa.team }).ok, 'étape 454 : le même Dieu-roi qu\'un autre joueur, possible');
    assert.ok(!zones.allied(room.game ?? { teams: { [pa.id]: pa.team, [pb.id]: pb.team } }, pa.id, pb.id), 'sans être alliés');
    assert.ok(manager.setTeam(room, pb, { team: f }).ok);
    assert.equal(manager.setTeam(room, pb, { playerId: pc.id, team: free() }).code, 'not_allowed_team');
    const g = free();
    assert.ok(manager.setTeam(room, pa, { playerId: pc.id, team: g }).ok, 'l\'hôte');
    assert.equal(pc.team, g);
    assert.equal(manager.setTeam(room, pa, { team: 'Zeus' }).code, 'bad_message');
    assert.ok(manager.setSlot(room, pa, { slot: 4, value: 'easy' }).ok);
    const bot = [...room.players.values()].find((p) => p.bot);
    assert.ok(zones.TEAMS.includes(bot.team) && ![pa.team, pb.team, pc.team].includes(bot.team), 'l\'IA reçoit un Dieu-roi libre');
    assert.ok(manager.setSlot(room, pa, { slot: 4, value: 'open' }).ok);
  });

  await step('au lancement, deux joueurs peuvent garder le même Dieu-roi (étape 454)', () => {
    pc.team = pb.team; // (forcé : ne passe pas par setTeam)
  });

  assert.ok(manager.startGame(room, pa).ok);
  await sleep(150);
  const game = room.game;
  let t = game.startAt + 1000;
  const run = (s) => { for (let k = 0; k < s * 5; k++) { t += 200; manager.tick(t); } };
  for (const p of [pa, pb, pc]) Object.assign(game.economy[p.id], { at: t, stock: { ...game.economy[p.id].stock, wood: 1e6 }, workers: 500 });
  const army = (p, x, z, men) => {
    if (!game.towers.some((q) => q.owner === p.id && zones.isBarracks(q))) giveBarracks(game, p.id);
    assert.ok(manager.buildArmy(room, p, t).ok);
    const q = game.armies.at(-1);
    Object.assign(q, { x, z, path: null, at: t, men, hp: men * zones.SOLDIER_HP });
    return q;
  };

  await step('chacun pour soi : le même Dieu-roi pour deux joueurs, personne n\'est allié', () => {
    assert.equal(game.teams[pc.id], game.teams[pb.id], 'le doublon est gardé');
    assert.ok(!zones.allied(game, pa.id, pb.id) && !zones.allied(game, pb.id, pc.id) && !zones.allied(game, pa.id, pc.id));
    assert.deepEqual(game.alliances, {});
  });

  await step('le dernier joueur debout gagne (seul)', () => {
    for (const victim of [pc, pb]) {
      const cz = game.zones[victim.id];
      const hit = army(pa, cz[0] + 6, cz[1], 600);
      assert.ok(manager.attack(room, pa, { id: hit.id, target: { kind: 'center', id: victim.id } }, t).ok);
      run(14);
      assert.ok(game.eliminated.includes(victim.id), `${victim.name} éliminé`);
    }
    const over = last(b, 'game_over');
    assert.ok(over, 'partie gagnée');
    assert.equal(over.winnerId, pa.id);
    assert.equal(over.winnerName, 'Alice');
  });

  console.log(`\n${n} vérifications réussies.`);
  manager.shutdown?.();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
