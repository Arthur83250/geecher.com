// Hasard cryptographique, le même dans Node (serveur) et dans le navigateur (partie solo) : globalThis.crypto (Web Crypto).

const cryptoApi = globalThis.crypto;

/** Un entier au hasard dans [min, max[ — randomInt(n) : dans [0, n[ (comme node:crypto). */
export function randomInt(min, max) {
  if (max === undefined) { max = min; min = 0; }
  const range = max - min;
  if (!(range > 0) || range > 2 ** 32) throw new RangeError('randomInt : intervalle invalide');
  const limit = Math.floor(2 ** 32 / range) * range; // (sans biais : on rejette la fin de l'intervalle)
  const buf = new Uint32Array(1);
  do cryptoApi.getRandomValues(buf); while (buf[0] >= limit);
  return min + (buf[0] % range);
}

/** `bytes` octets au hasard, en hexadécimal (2 caractères par octet). */
export function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  cryptoApi.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}
