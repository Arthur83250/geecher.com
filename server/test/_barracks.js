'use strict';

// Étape 133 : les armées se construisent dans une caserne. Pour les tests : une caserne finie, posée tout de suite près du
// centre de commandement d'un joueur (sans passer par l'achat ni le chantier).
const zones = require('../src/biomes/abondance/zones.js');

function giveBarracks(game, pid, near = null) {
  const c = near ?? game.zones[pid];
  const others = {
    nodes: game.resources.map(([, x, z]) => [x, z]),
    centers: Object.values(game.zones),
    towers: (game.towers ?? []).map((t) => [t.x, t.z]),
  };
  const influence = [{ x: game.zones[pid][0], z: game.zones[pid][1], R: 200 }]; // (on ne vérifie que la place libre)
  for (let d = 11; d <= 40; d += 2) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const x = Math.round((c[0] + Math.cos(a) * d) * 100) / 100, z = Math.round((c[1] + Math.sin(a) * d) * 100) / 100;
      if (!zones.towerSpotOk(x, z, influence, others)) continue;
      const b = { id: game.nextTowerId++, owner: pid, x, z, type: 'barracks' };
      game.towers.push(b);
      game.hp.towers[b.id] = zones.barracksMaxHp(game.economy[pid]);
      return b;
    }
  }
  throw new Error('pas de place pour une caserne');
}

module.exports = { giveBarracks };
