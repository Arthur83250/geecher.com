'use strict';

// Étape 251 : filtre des messages entre joueurs — les mots grossiers, insultants ou injurieux (et leurs abréviations
// courantes) sont remplacés par des étoiles, lettre pour lettre (« t'es un ****** »).
//
// Le texte est d'abord normalisé, pour attraper les variantes : minuscules, sans accents, « leet speak » (0 → o, 1 → i,
// 3 → e, 4 → a, 5 → s, @ → a, $ → s…), lettres étirées reconnues (« puuuute », « connnnard » — mais « baisse » n'est pas
// « baise » : une lettre simple du mot interdit n'accepte qu'elle-même ou 3 fois et plus), points, tirets, étoiles et
// soulignés ignorés à l'intérieur d'un mot (« f.d.p », « con_nard »). Un mot n'est reconnu qu'entier (« con » n'attrape
// ni « conseil » ni « falcon ») ; un mot suivi de « * » dans la liste attrape aussi tout ce qui le prolonge
// (« encul* » : enculé, enculer, enculés…). Les expressions de plusieurs mots s'écrivent avec des espaces.

const WORDS = [
  // ----- Français : grossièretés -----
  'merd*', 'putain*', 'ptn', 'ptin', 'bordel', 'chier', 'chie', 'chiasse', 'foutre', 'nique*', 'niquer', 'nik', 'niker',
  'baise', 'baiser', 'baiseur*', 'baiseuse*', 'encul*', 'bite', 'bites', 'bitte', 'teub', 'zob', 'couille*', 'chatte',
  'nichon*', 'branleur*', 'branleuse*', 'branlette*', 'branler', 'suce', 'suceur*', 'suceuse*', 'cul', 'culs', 'trouduc*',
  'trou du cul',
  // ----- Français : insultes -----
  'con', 'cons', 'conne', 'connes', 'connard*', 'conard*', 'connasse*', 'conasse*', 'connerie*', 'salope', 'salopes', 'salopard*', 'salaud*',
  'pute*', 'putes', 'petasse*', 'pouffiasse*', 'poufiasse*', 'grognasse*', 'catin*', 'garce*', 'chienne*', 'batard*',
  'enfoire*', 'abruti*', 'debile*', 'cretin*', 'imbecile*', 'idiot*', 'bouffon*', 'tocard*', 'toquard*',
  'mongol', 'mongole', 'mongols', 'gogol*', 'triso', 'trisos', 'ordure*', 'raclure*', 'sous merde',
  'ta gueule', 'ferme ta gueule', 'ta mere', 'tamere', 'ta race', 'va te faire', 'nique ta mere',
  // ----- Français : injures discriminatoires -----
  'pd', 'pede', 'pedes', 'tapette*', 'tarlouze*', 'tafiole*', 'fiotte*', 'gouine*', 'negre*', 'negresse*', 'bougnoul*',
  'bicot*', 'youpin*', 'bamboula*', 'sale arabe', 'sale noir', 'sale juif',
  // ----- Français : abréviations -----
  'fdp', 'ntm', 'tg', 'ftg', 'vtff', 'vtf', 'ntr', 'nsm', 'jtenc*', 'jtencule*',
  // ----- Anglais -----
  'fuck*', 'fck*', 'fuk', 'fuking', 'fucking', 'motherf*', 'shit*', 'bitch*', 'biatch*', 'bastard*', 'asshole*', 'dick',
  'dicks', 'dickhead*', 'cock', 'cocks', 'cocksucker*', 'cunt*', 'whore*', 'slut*', 'fag', 'fags', 'faggot*', 'nigg*',
  'retarded', 'dumbass*', 'jackass*', 'wanker*', 'twat*', 'prick*', 'pussy', 'pussies', 'son of a bitch',
  // ----- Anglais : abréviations -----
  'wtf', 'stfu', 'gtfo', 'kys', 'fu', 'mf', 'mofo*', 'omfg', 'sob',
];

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '€': 'e', '!': 'i', '|': 'i' };
const SKIP = new Set(['.', '-', '_', '*', '+', '~', '^', '`', '"', '¨']); // ignorés à l'intérieur d'un mot
const letter = (c) => /[a-z0-9]/.test(c);

/**
 * Texte normalisé, et pour chaque caractère normalisé l'intervalle [début, fin) du texte d'origine dont il vient.
 * Les espaces (et la ponctuation qui sépare les mots) deviennent un seul espace.
 */
function normalize(text) {
  let out = '';
  const map = [];
  const push = (c, i, j) => {
    if (c === ' ') { if (out === '' || out.endsWith(' ')) { if (map.length) map[map.length - 1][1] = j; return; } }
    out += c; map.push([i, j]);
  };
  const chars = Array.from(text);
  let pos = 0;
  for (const ch of chars) {
    const i = pos, j = pos + ch.length;
    pos = j;
    let c = ch.toLowerCase();
    if (c === 'œ') c = 'oe'; else if (c === 'æ') c = 'ae'; else if (c === 'ß') c = 'ss';
    c = c.normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (LEET[c] !== undefined) c = LEET[c];
    if (c.length === 1 && SKIP.has(c)) { if (map.length) map[map.length - 1][1] = j; continue; }
    if (c.length === 0) continue;
    for (const k of c) push(letter(k) ? k : ' ', i, j);
  }
  return { out, map };
}

const PATTERNS = WORDS.map((w) => {
  const stem = w.endsWith('*');
  const n = normalize(stem ? w.slice(0, -1) : w).out.trim();
  const body = n.replace(/([a-z0-9])\1*| /g, (run, c) => (run === ' ' ? ' ' : run.length === 1 ? `(?:${c}|${c}{3,})` : `${c}{2,}`));
  return new RegExp(`(?<![a-z0-9])${body}${stem ? '[a-z0-9]*' : ''}(?![a-z0-9])`, 'g');
});

/** Le message, avec les mots interdits remplacés par des étoiles (les espaces sont gardés). */
function filterMessage(text) {
  const { out, map } = normalize(text);
  const hide = new Uint8Array(text.length);
  let any = false;
  for (const re of PATTERNS) {
    re.lastIndex = 0;
    for (let m; (m = re.exec(out));) {
      const a = map[m.index][0], b = map[m.index + m[0].length - 1][1];
      for (let k = a; k < b; k++) hide[k] = 1;
      any = true;
    }
  }
  if (!any) return text;
  let res = '';
  for (let k = 0; k < text.length; k++) res += hide[k] && !/\s/.test(text[k]) ? '*' : text[k];
  return res;
}

module.exports = { filterMessage, WORDS };
