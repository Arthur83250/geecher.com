// Page d'accueil : crée un salon puis ouvre la page du salon.

import { Net } from './net.js';

const gameId = document.getElementById('game-home').dataset.game;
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
      location.assign(`/${gameId}/salon/${encodeURIComponent(msg.code)}`);
    } else if (msg.type === 'error') {
      fail(msg.message);
    }
  });

  net.on('gave_up', () => fail('Impossible de joindre le serveur de jeu.'));
  net.connect();
});

// Retour avec le bouton "précédent" : la page peut revenir figée dans l'état "en cours"
window.addEventListener('pageshow', (event) => {
  if (event.persisted) reset();
});
