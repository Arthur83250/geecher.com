// Les AUTRES joueurs : une capsule colorée avec un "visage" (la visière indique où il regarde)
// et son pseudo au-dessus de la tête. Leurs positions arrivent 20 fois par seconde ; on les
// affiche avec 100 ms de retard en interpolant entre deux positions reçues, ce qui donne un
// mouvement fluide même si les paquets arrivent de façon irrégulière.

import * as THREE from 'three';
import { CAPSULE_RADIUS, CAPSULE_HEIGHT } from './player.js';

export const INTERP_DELAY = 100; // ms
const MAX_BUFFER_MS = 1500;

import { colorFor, PLAYER_COLORS } from '../shared/palette.js';
export { colorFor, PLAYER_COLORS };

const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Étiquette de pseudo (sprite). Retourne null si le canvas 2D n'est pas disponible. */
function makeNameTag(name, color) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return null;
  canvas.width = 256;
  canvas.height = 64;
  ctx.font = '600 30px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  const width = Math.min(248, ctx.measureText(name).width + 28);
  ctx.beginPath();
  ctx.roundRect?.((256 - width) / 2, 8, width, 48, 14);
  if (!ctx.roundRect) ctx.rect((256 - width) / 2, 8, width, 48);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(name, 128, 33, 232);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, fog: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.1, 0.275, 1);
  sprite.position.y = CAPSULE_HEIGHT + 0.3;
  sprite.renderOrder = 2;
  return sprite;
}

class RemotePlayer {
  constructor(id, name, spawn) {
    this.id = id;
    this.name = name;
    this.spawn = spawn;
    this.samples = []; // { t (ms, horloge du joueur local), x, y, z, yaw }
    this.group = new THREE.Group();
    this.group.visible = false; // tant qu'on n'a aucune position
    this.build();
  }

  build() {
    const color = new THREE.Color(colorFor(this.spawn));
    const bodyGeometry = new THREE.CapsuleGeometry(CAPSULE_RADIUS, CAPSULE_HEIGHT - 2 * CAPSULE_RADIUS, 4, 14);
    this.bodyMaterial = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.6 });
    const body = new THREE.Mesh(bodyGeometry, this.bodyMaterial);
    body.position.y = CAPSULE_HEIGHT / 2;

    // Visière : un petit bloc sombre à hauteur des yeux, côté regard (-z quand yaw = 0)
    const visorGeometry = new THREE.BoxGeometry(0.5, 0.16, 0.2);
    this.visorMaterial = new THREE.MeshStandardMaterial({ color: 0x0b0e17, roughness: 0.3 });
    const visor = new THREE.Mesh(visorGeometry, this.visorMaterial);
    visor.position.set(0, 1.6, -CAPSULE_RADIUS + 0.04);

    this.geometries = [bodyGeometry, visorGeometry];
    this.group.add(body, visor);
    this.setName(this.name);
  }

  setName(name) {
    this.name = name;
    if (this.tag) {
      this.group.remove(this.tag);
      this.tag.material.map?.dispose();
      this.tag.material.dispose();
    }
    this.tag = makeNameTag(name, colorFor(this.spawn));
    if (this.tag) this.group.add(this.tag);
  }

  push(sample) {
    const last = this.samples.at(-1);
    if (last && sample.serverT <= last.serverT) return; // paquet en retard ou doublon
    this.samples.push(sample);
    const oldest = sample.t - MAX_BUFFER_MS;
    while (this.samples.length > 2 && this.samples[1].t < oldest) this.samples.shift();
  }

  /** Place la capsule à la position qu'avait le joueur à l'instant `t`. */
  place(t) {
    const s = this.samples;
    if (s.length === 0) return;
    let a = s[0];
    let b = s[0];
    for (let i = 0; i < s.length; i++) {
      if (s[i].t <= t) a = b = s[i];
      else { b = s[i]; break; }
    }
    // t avant le premier échantillon -> a = b = premier ; t après le dernier -> a = b = dernier
    const span = b.t - a.t;
    const k = span > 0 ? Math.min(1, Math.max(0, (t - a.t) / span)) : 0;
    this.group.position.set(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.z, b.z, k));
    this.group.rotation.y = lerpAngle(a.yaw, b.yaw, k);
    this.group.visible = true;
  }

  dispose() {
    for (const g of this.geometries) g.dispose();
    this.bodyMaterial.dispose();
    this.visorMaterial.dispose();
    if (this.tag) { this.tag.material.map?.dispose(); this.tag.material.dispose(); }
  }
}

export class RemotePlayers {
  /** @param scene  scène Three.js où ajouter les capsules */
  constructor(scene) {
    this.scene = scene;
    this.players = new Map(); // id -> RemotePlayer
    this.offset = null; // horloge locale moins horloge du serveur (ms), lissée
    this.roster = new Map(); // id -> { name, spawn }
    this.meId = null;
  }

  /** Liste des joueurs du salon : crée, renomme et retire les capsules. */
  setRoster(players, meId) {
    this.meId = meId;
    this.roster = new Map(players.map((p) => [p.id, p]));

    for (const [id, remote] of this.players) {
      const info = this.roster.get(id);
      if (!info) {
        this.scene.remove(remote.group);
        remote.dispose();
        this.players.delete(id);
      } else if (info.name !== remote.name) {
        remote.setName(info.name);
      }
    }
  }

  #get(id) {
    let remote = this.players.get(id);
    if (!remote) {
      const info = this.roster.get(id);
      if (!info || id === this.meId) return null; // joueur inconnu (ou moi) : on ignore
      remote = new RemotePlayer(id, info.name, info.spawn);
      this.players.set(id, remote);
      this.scene.add(remote.group);
    }
    return remote;
  }

  /** Message `snapshot` : { t (ms serveur), p: [[id, x, y, z, yaw], ...] }. */
  applySnapshot(msg, receivedAt) {
    if (!msg || !Array.isArray(msg.p) || typeof msg.t !== 'number') return;

    const gap = receivedAt - msg.t;
    this.offset = this.offset === null ? gap : this.offset * 0.9 + gap * 0.1;

    for (const entry of msg.p) {
      if (!Array.isArray(entry) || entry.length < 5) continue;
      const [id, x, y, z, yaw] = entry;
      if (typeof id !== 'string' || ![x, y, z, yaw].every(Number.isFinite)) continue;
      this.#get(id)?.push({ t: msg.t + this.offset, serverT: msg.t, x, y, z, yaw }); // t exprimé sur l'horloge locale lissée
    }
  }

  /** À appeler à chaque image avec l'horloge locale (ms). */
  update(now) {
    const renderTime = now - INTERP_DELAY;
    for (const remote of this.players.values()) remote.place(renderTime);
  }

  dispose() {
    for (const remote of this.players.values()) {
      this.scene.remove(remote.group);
      remote.dispose();
    }
    this.players.clear();
  }
}
