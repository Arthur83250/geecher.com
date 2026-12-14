'use strict';

// Étape 251 : messages entre joueurs — aux alliés (étape 285 : ceux avec qui on a une alliance en cours) ou à tous ; mots grossiers remplacés par des étoiles ;
// longueur limitée ; pas plus de 4 messages par 5 s. Usage : node test/chat.js (depuis server/)

const assert = require('node:assert/strict');
const { RoomManager } = require('../src/engine/rooms.js');
const { filterMessage } = require('../src/engine/chat-filter.js');

const fakeWs = () => { const ws = { readyState: 1, sent: [], send(s) { ws.sent.push(JSON.parse(s)); } }; return ws; };
const chats = (ws) => ws.sent.filter((m) => m.type === 'chat');
let n = 0;
function step(name, fn) { fn(); n++; console.log('  ok  ' + name); }

const manager = new RoomManager({ batchEconomy: false, placeMs: 100, closeDelayMs: 150, fog: false });
const a = fakeWs(), b = fakeWs(), c = fakeWs();
manager.createRoom(a, 'Alice', 'abondance');
const room = [...manager.rooms.values()][0];
manager.joinRoom(b, room.code, 'Bob', undefined, 'abondance');
manager.joinRoom(c, room.code, 'Cleo', undefined, 'abondance');
const [pa, pb, pc] = room.sortedPlayers();
let t = 1e6;
manager.startGame(room, pa);
room.game.alliances = { [require('../src/biomes/abondance/zones.js').pairKey(pa.id, pb.id)]: { a: pa.id, b: pb.id, until: Infinity } }; // (Alice et Bob sont alliés)

step('aux alliés : seulement ses alliés (l\'auteur compris)', () => {
  assert.ok(manager.chat(room, pa, { text: '  On attaque au nord ', scope: 'team' }, t).ok);
  for (const ws of [a, b]) assert.deepEqual(chats(ws).at(-1), { type: 'chat', from: pa.id, name: 'Alice', scope: 'team', text: 'On attaque au nord', at: t });
  assert.equal(chats(c).length, 0, 'l\'adversaire ne le reçoit pas');
});

step('à tous : tout le salon ; une portée inconnue = aux alliés', () => {
  assert.ok(manager.chat(room, pc, { text: 'gg', scope: 'all' }, t += 2000).ok);
  for (const ws of [a, b, c]) assert.equal(chats(ws).at(-1).text, 'gg');
  assert.ok(manager.chat(room, pc, { text: 'seul', scope: 'nope' }, t += 2000).ok);
  assert.equal(chats(c).at(-1).text, 'seul');
  assert.notEqual(chats(a).at(-1).text, 'seul');
});

step('mots grossiers remplacés par des étoiles ; texte nettoyé et limité à 200 caractères ; message vide ignoré', () => {
  manager.chat(room, pa, { text: 'espèce de C0NNARD, fdp\u0007', scope: 'all' }, t += 2000);
  assert.equal(chats(c).at(-1).text, 'espèce de *******, ***');
  manager.chat(room, pa, { text: 'x'.repeat(500), scope: 'all' }, t += 2000);
  assert.equal(chats(c).at(-1).text.length, 200);
  const before = c.sent.length;
  assert.ok(manager.chat(room, pa, { text: '   ', scope: 'all' }, t += 2000).ok);
  assert.equal(c.sent.length, before);
  assert.equal(manager.chat(room, pa, { text: 42 }, t).code, 'bad_message');
});

step('pas plus de 4 messages par 5 s', () => {
  t += 10000;
  for (let k = 0; k < 4; k++) assert.ok(manager.chat(room, pb, { text: 'a' + k }, t + k).ok);
  assert.equal(manager.chat(room, pb, { text: 'trop' }, t + 10).code, 'chat_too_fast');
  assert.ok(manager.chat(room, pb, { text: 'ok' }, t + 5001).ok);
});

step('le filtre : variantes attrapées, mots innocents épargnés', () => {
  for (const [i, o] of [['puuuute', '*******'], ['f.d.p', '*****'], ['ta gueule', '** ******'], ['Merdique', '********'], ['fuck', '****'], ['enculé', '******']]) assert.equal(filterMessage(i), o, i);
  for (const s of ['la production baisse', 'en retard', 'technique conseil constructions calcul', 'le cône', 'gg wp', 'salopette', 'Cul-de-sac']) assert.equal(filterMessage(s), s, s);
});

console.log(`chat : ${n} étapes ok`);
process.exit(0);
