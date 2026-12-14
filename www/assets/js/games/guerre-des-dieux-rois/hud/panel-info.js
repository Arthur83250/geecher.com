// Étape 198 : le CONTENU du panneau « Unité / bâtiment » — le titre, la miniature, les PV, les lignes (dégâts, gains, réserve…),
// le propriétaire de l'élément sélectionné ou inspecté (étape 603 : sorti de game.js ; l'affichage : info-panel.js).

import { isConvoy, isBarracks, barracksLevel, ccStars, ROCK_WOOD, NIGHT_DECOR, NIGHT_RELICS, MINE_DAMAGE, NODE_RESERVE, TURRET_LEVEL_COST, TURRET_MAX_LEVEL, turretDamage } from '../../../biomes/abondance/zones.js';
import { armyRank, damageOf, fmtDamage } from '../army-stats.js';
import { DECOR } from '../../../biomes/abondance/terrain.js';

const kindOf = (a) => a?.kind ?? 'infantry';

/**
 * world() : l'état de la partie — { myId, armyList, towerList, mineList, ecoAll, resList, exploited, buildList, nameOfId, teamOfId } ;
 * labels, relics, resources, armies : les modules du jeu ; le reste : ses fonctions (heure, Obscurité, alliés, prix…).
 * Renvoie { info(t) : le contenu du panneau pour la cible t (ou null), imageOf(t) : la sorte de miniature (unit-images.js) }.
 */
export function createPanelInfo({ world, labels, relics, resources, armies, clock, isDark, isAlly, canAct, buildingOf, reserveLeft, inMyZone, priceInfo, lootText, onTurretLevel, detector = () => false }) {
  let myId, armyList, towerList, mineList, ecoAll, resList, exploited, buildList, nameOfId, teamOfId;
  const sync = () => ({ myId, armyList, towerList, mineList, ecoAll, resList, exploited, buildList, nameOfId, teamOfId } = world());
  const ownerOfTarget = (t) => (t.kind === 'center' ? t.id : t.kind === 'exploit' ? exploited[t.index] : t.kind === 'tower' ? towerList.find((q) => q.id === t.id)?.owner
    : t.kind === 'mine' ? mineList.find((q) => q.id === t.id)?.owner : t.kind === 'army' ? armyList.find((q) => q.id === t.id)?.owner : undefined);
  const whoText = (o) => (o === undefined || o === null ? null : `${nameOfId[o] ?? 'Joueur'}${o === myId ? ' (toi)' : isAlly(o) ? ' (allié)' : ''}`); // (étape 389 : sans le Dieu-roi)
  const EXPLOITED_IMAGE = { forest: 'forestCut', coal: 'coalMine', oil: 'oilPump', uranium: 'nuclearPlant', crystal: 'crystalDrill' }; // (étape 269 : la foreuse à cristaux)
  /** La sorte d'image (unit-images.js) d'un élément sélectionné. */
  function imageOf(t) {
    if (t.kind === 'army') { const a = armyList.find((q) => q.id === t.id); return isConvoy(a) ? 'workers' : kindOf(a) === 'ancient' ? 'ancient' : `${kindOf(a)}${a?.dark ? '-dark' : ''}`; } // (étape 462 : la tourelle ancienne — l'image de la tourelle, en attendant la sienne) // (étape 273 : obscure)
    if (t.kind === 'tower') { const tw = towerList.find((q) => q.id === t.id); return isBarracks(tw) ? `barracks-${tw.dark ? 'dark-' : ''}${barracksLevel(ecoAll[tw.owner])}` : 'tower'; } // (étape 212 : selon le niveau)
    if (t.kind === 'center') return `center-${Math.max(0, (ecoAll[t.id]?.ccLevel ?? 1) - 1)}`;
    if (t.kind === 'exploit') { const type = resList[t.index]?.[0]; return exploited[t.index] !== undefined ? EXPLOITED_IMAGE[type] ?? type : type; }
    if (t.kind === 'decor') return `decor-${DECOR[t.index]?.kind}`; // (étape 316 : les monuments neutres)
    if (t.kind === 'relic') return null; // (étape 281 : pas encore de miniature)
    return t.kind; // center, mine, boulder, rock
  }
  /** Étape 517 : le niveau d'une tourelle mécanique et, si elle est à moi, « +1 niveau » — affichés en bas de sa miniature. */
  function turretLevelOf(a) {
    const level = a.level ?? 1;
    const order = buildList.find((b) => b.kind === 'recruit' && b.ref === a.id) ?? null;
    const queued = order?.count ?? 0, next = level + queued;
    const out = { text: `Niv. ${level}${queued ? ` (+${queued})` : ''}`, up: null };
    if (a.owner !== myId || !canAct()) return out;
    const p = armies.positionOf(a.id, clock());
    const inZone = !!p && inMyZone(p.x, p.z);
    const pr = priceInfo(TURRET_LEVEL_COST);
    const progress = order && order.per > 0 ? Math.max(0, Math.min(1, (clock() - order.from) / order.per)) : null;
    // (étape 628 : le bouton garde toujours son texte « Niveau N » — seul N change ; les niveaux en attente sont dans une pastille
    // en haut à gauche de la miniature, comme les armées : « N en cours »)
    const lvLabel = `Niveau ${level}`;
    out.queued = queued ? `${queued} en cours` : '';
    if (next >= TURRET_MAX_LEVEL) out.up = { label: lvLabel, disabled: true, title: `Niveau ${TURRET_MAX_LEVEL} au plus`, progress };
    else out.up = { label: lvLabel, disabled: pr.missing.length > 0 || !inZone, progress,
      title: !inZone ? 'La tourelle doit être dans ta zone d\'influence (centre, tour ou caserne)' : pr.missing.length ? pr.reason : `+1 niveau : ${pr.text} (+${turretDamage(next + 1) - turretDamage(next)} dégâts par salve)`,
      onClick: () => onTurretLevel?.(a.id) };
    return out;
  }
  function panelInfo(t) {
    if (!t) return null;
    if (t.kind === 'group') { // (étape 201 : plusieurs armées : seulement la plus avancée — canonniers avant saboteurs avant guerriers…)
      const list = t.ids.map((id) => armyList.find((q) => q.id === id)).filter(Boolean);
      if (!list.length) return null;
      const top = list.reduce((b, a) => (armyRank(a) > armyRank(b) ? a : b), list[0]);
      const info = panelInfo({ kind: 'army', id: top.id, owner: top.owner });
      // (étape 582 : plus de « N armées sélectionnées » — elles sont dans le panneau « Armée »)
      return info;
    }
    const info = labels.infoOf(t);
    if (!info) return null;
    const o = ownerOfTarget(t);
    let stars = ''; // (étape 508 : le niveau du centre, en étoiles, sous le nom)
    let name = o !== undefined && nameOfId[o] ? info.title.replace(`${nameOfId[o]} — `, '') : info.title;
    if (t.kind === 'center') { const lv = ecoAll[t.id]?.ccLevel ?? 1; name = 'CDC'; stars = ccStars(lv); } // (étape 508 : le niveau seulement en étoiles — niv. 0 : aucune ; étape 509 : « CDC », les étoiles à droite) // (étape 389 : son niveau dans le nom ; étape 390 : + ses étoiles)
    const lines = [], status = []; // (étape 489 : status — des pastilles sous les PV)
    let hp = info.hp;
    if (t.kind === 'army') {
      const a = armyList.find((q) => q.id === t.id);
      if (a) {
        if (a.hp !== undefined) hp = { hp: a.hp, max: a.maxHp ?? a.hp };
        // Étape 518 : les statistiques d'une unité — ses PV actuels, puis ses dégâts (un simple nombre ; rien si elle n'en fait pas)
        if (hp) lines.push(`${Math.max(0, Math.ceil(hp.hp))} PV`); // (étape 525 : « 3000 PV », avec un espace)
        const dmg = isConvoy(a) ? 0 : damageOf(a, ecoAll[a.owner]);
        if (dmg > 0) lines.push(`Dégâts : ${fmtDamage(dmg)}`);
        if (a.burnUntil > clock()) status.push({ text: `🔥 Brûlure · ${Math.ceil((a.burnUntil - clock()) / 1000)} s`, tone: 'burn' }); // (étape 489 : Kleomène)
      }
    } else if (t.kind === 'center') { /* (étape 389 : le niveau est dans le nom ; rien d'autre sous les PV) */ }
    else if (t.kind === 'exploit' && o === undefined) lines.push('Ressource libre'); // (étape 421 ; étape 565 : plus de « Exploitée par … » — le joueur est dans le titre)
    // Étape 558 : un objet neutre — ses PV et ce qu'il rapporte (plus de description) ; le rocher sur gisement : ses PV seuls
    else if (t.kind === 'boulder' || t.kind === 'rock' || t.kind === 'decor' || t.kind === 'relic') {
      if (hp) lines.push(`${Math.max(0, Math.ceil(hp.hp))} PV`);
      if (t.kind === 'rock') lines.push(`Gains : ${ROCK_WOOD[0]} à ${ROCK_WOOD[1]} bois`);
      else if (t.kind === 'decor') lines.push(`Gains : ${lootText(NIGHT_DECOR[DECOR[t.index]?.kind]?.crystal)}`);
      else if (t.kind === 'relic') lines.push(`Gains : ${lootText(NIGHT_RELICS.types[relics.dataOf(t.id)?.type]?.crystal)}`);
    }
    const ak = t.kind === 'army' ? kindOf(armyList.find((q) => q.id === t.id)) : null;
    if (info.tag && t.kind !== 'center' && t.kind !== 'army' && !(t.kind === 'exploit' && buildingOf('exploit', t.index))) lines.push(...info.tag.split('\n')); // (étape 518 : une unité — seulement ses PV et ses dégâts)
    if (t.kind === 'mine') lines.splice(0, lines.length, `Dégâts : ${MINE_DAMAGE}`); // (étape 438 : la mine enterrée ; étape 518 : le nombre seul)
    if ((t.kind === 'center' || t.kind === 'tower' || t.kind === 'exploit') && hp) lines.unshift(`${Math.max(0, Math.ceil(hp.hp))} PV`); // (étape 537 : les bâtiments aussi — leurs PV, comme les unités)
    const neutral = t.kind === 'boulder' || t.kind === 'rock' || t.kind === 'decor' || t.kind === 'relic';
    const reserve = t.kind === 'exploit' && resList[t.index] ? (resources.isExhausted(t.index) ? 0 : Math.max(0, Math.min(1, reserveLeft(t.index) / NODE_RESERVE))) : null; // (étape 421 : la jauge de réserve)
    const reserveText = reserve === null ? null : `${Math.max(0, Math.floor(resources.isExhausted(t.index) ? 0 : reserveLeft(t.index))).toLocaleString('fr-FR')} disponibles`; // (étape 539 : le nombre, sous la jauge)
    const tl = t.kind === 'army' && ['turret'].includes(ak) ? turretLevelOf(armyList.find((q) => q.id === t.id)) : null; // (étape 517)
    const hpBar = !['infantry', 'saboteur', 'archer'].includes(ak); // (étape 520 : guerriers, pilleurs, canonniers — leurs PV changent sans cesse : pas de jauge)
    return { title: name, stars, level: tl, hpBar, image: imageOf(t), badge: t.kind === 'decor' && !isDark() ? 'Indestructible' : null, // (étape 569 : la pastille sur la miniature)
      foeTeam: o != null && o !== myId && !isAlly(o) && !neutral ? teamOfId[o] ?? null : null, // (étape 589 : le portrait du Dieu-roi ennemi)
      tags: detector(t) ? [{ text: '📡 Détecteur', title: 'Révèle les mines ennemies enterrées et les unités rendues invisibles dans sa zone.' }] : [], // (étape 609 : au-dessus des PV)
      owner: neutral ? 'Neutre' : t.kind === 'exploit' ? null : whoText(o), color: info.color, hp, lines, status, reserve, reserveText, note: t.kind === 'center' || neutral ? null : info.note }; // (étape 441 : le rocher — sa phrase est dans les lignes, en blanc)
  }
  return {
    info(t) { sync(); return panelInfo(t); },
    imageOf(t) { sync(); return imageOf(t); },
  };
}
