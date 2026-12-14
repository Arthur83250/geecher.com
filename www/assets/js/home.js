// Page d'un jeu. Étape 650 : deux modes de jeu —
//   Solo : ouvre <base>/solo (la partie tourne dans le navigateur : aucun salon sur le serveur ; les IA se choisissent là-bas) ;
//   Multijoueur : crée un salon sur le serveur puis ouvre sa page (<base>/salon/CODE).

import { Net } from './net.js';

const root = document.getElementById('game-home');
const gameId = root.dataset.game;
const base = root.dataset.base || `/${gameId}`;
const form = document.getElementById('create-form');
const nameInput = document.getElementById('name');
const button = document.getElementById('create-button');
const message = document.getElementById('form-message');

function loadName() {
  try { return localStorage.getItem('geecher:name') ?? ''; } catch { return ''; }
}
function saveName(name) {
  try { localStorage.setItem('geecher:name', name); } catch { /* stockage indisponible */ }
}
function saveToken(code, token) {
  try { sessionStorage.setItem('geecher:room:' + code, token); } catch { /* stockage indisponible */ }
}

nameInput.value = loadName();

let busy = false;

function reset(text = '') {
  busy = false;
  button.disabled = false;
  message.textContent = text;
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (busy) return;

  busy = true;
  button.disabled = true;
  message.textContent = 'Création du salon…';

  const name = nameInput.value.trim();
  const net = new Net();
  let sent = false;

  const fail = (text) => {
    net.close();
    reset(text);
  };

  net.on('open', () => {
    if (sent) return;
    sent = true;
    net.send('create_room', name ? { game: gameId, name } : { game: gameId });
  });

  net.on('message', (msg) => {
    if (msg.type === 'welcome') {
      if (name) saveName(name);
      saveToken(msg.code, msg.token);
      net.close();
      location.assign(`${base}/salon/${encodeURIComponent(msg.code)}`);
    } else if (msg.type === 'error') {
      fail(msg.message);
    }
  });

  net.on('gave_up', () => fail('Impossible de joindre le serveur de jeu.'));
  net.connect();
});

// Solo : pas de serveur — on retient le pseudo et on ouvre la partie (les IA et leur niveau se choisissent ensuite)
document.getElementById('solo-button')?.addEventListener('click', () => {
  const name = nameInput.value.trim();
  if (name) saveName(name);
  location.assign(`${base}/solo`);
});

// Retour avec le bouton "précédent" : la page peut revenir figée dans l'état "en cours"
window.addEventListener('pageshow', (event) => {
  if (event.persisted) reset();
});
