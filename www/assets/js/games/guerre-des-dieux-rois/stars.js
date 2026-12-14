// Étape 545 : les étoiles (niveau du centre de commandement) en SVG — l'emoji ⭐ s'affiche différemment selon l'appareil.
// Les textes du jeu gardent « ⭐ » (ccStars, descriptions…) : pendant la partie, chaque ⭐ affiché dans la page est remplacé par
// une petite étoile SVG. Elle garde le caractère dans un <desc> : textContent ne change pas, et les panneaux (qui comparent
// leur texte avant de le réécrire) ne la redessinent pas à chaque image.
// Étape 559 : de même pour l'ouvrier (👷) — un profil coiffé d'un casque de chantier.

const ICONS = {
  '⭐': { cls: 'dn-star', body: '<path d="M12 2.4l2.95 6.1 6.7.8-4.95 4.6 1.3 6.6L12 17.3l-6 3.2 1.3-6.6-4.95-4.6 6.7-.8z"/>' },
  '👷': {
    cls: 'dn-ico-worker',
    body: '<path class="w-body" d="M4.2 22c.7-3.6 3.8-5.6 7.8-5.6s7.1 2 7.8 5.6z"/>'
      + '<path class="w-body" d="M7.6 11.4c0 2.9 1.9 4.9 4.4 4.9s4.4-2 4.4-4.9z"/>'
      + '<path class="w-helmet" d="M6.4 10.4a5.6 5.6 0 0 1 11.2 0z"/>'
      + '<path class="w-helmet" d="M4.6 10.2h14.8v1.6H4.6z"/>'
      + '<path class="w-ridge" d="M12 5v3.6"/>',
  },
};
const ICON_RE = /⭐️?|👷(?:‍[♀♂]️?)?(?:[\u{1F3FB}-\u{1F3FF}])?/u;
const keyOf = (ch) => (ch.startsWith('👷') ? '👷' : '⭐');

function makeIcon(ch) {
  const ns = 'http://www.w3.org/2000/svg';
  const ic = ICONS[keyOf(ch)];
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', ic.cls);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const desc = document.createElementNS(ns, 'desc');
  desc.textContent = ch; // (le caractère d'origine : textContent inchangé)
  svg.append(desc);
  svg.insertAdjacentHTML('beforeend', ic.body); // (contenu fixe défini ici)
  return svg;
}

/** Remplace les ⭐ et 👷 des nœuds texte de `root` (hors SVG et champs de saisie) par leur symbole SVG. */
export function starify(root) {
  if (!root || root.nodeType !== 1 && root.nodeType !== 11) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (ICON_RE.test(n.nodeValue) && !n.parentNode?.closest?.('svg, textarea, input, script, style') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const found = [];
  while (walker.nextNode()) found.push(walker.currentNode);
  for (const n of found) {
    const frag = document.createDocumentFragment();
    const re = new RegExp(ICON_RE.source, 'gu');
    let last = 0, m;
    while ((m = re.exec(n.nodeValue))) {
      if (m.index > last) frag.append(document.createTextNode(n.nodeValue.slice(last, m.index)));
      frag.append(makeIcon(m[0]));
      last = m.index + m[0].length;
    }
    if (last < n.nodeValue.length) frag.append(document.createTextNode(n.nodeValue.slice(last)));
    n.parentNode?.replaceChild(frag, n);
  }
}

/** Surveille `root` : tout ⭐ ou 👷 qui apparaît devient un symbole SVG. Renvoie une fonction qui arrête la surveillance. */
export function observeStars(root = document.body) {
  starify(root);
  const obs = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') { if (ICON_RE.test(m.target.nodeValue ?? '')) starify(m.target.parentNode); continue; }
      for (const n of m.addedNodes) {
        if (n.nodeType === 3) { if (ICON_RE.test(n.nodeValue)) starify(n.parentNode); }
        else if (n.nodeType === 1 && ICON_RE.test(n.textContent ?? '')) starify(n);
      }
    }
  });
  obs.observe(root, { childList: true, characterData: true, subtree: true });
  return () => obs.disconnect();
}
