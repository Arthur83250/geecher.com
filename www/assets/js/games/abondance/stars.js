// Étape 545 : les étoiles (niveau du centre de commandement) en SVG — l'emoji ⭐ s'affiche différemment selon l'appareil.
// Les textes du jeu gardent « ⭐ » (ccStars, descriptions…) : pendant la partie, chaque ⭐ affiché dans la page est remplacé par
// une petite étoile SVG. Elle garde le caractère dans un <desc> : textContent ne change pas, et les panneaux (qui comparent
// leur texte avant de le réécrire) ne la redessinent pas à chaque image.

const STAR_RE = /⭐️?/;
const STAR_PATH = 'M12 2.4l2.95 6.1 6.7.8-4.95 4.6 1.3 6.6L12 17.3l-6 3.2 1.3-6.6-4.95-4.6 6.7-.8z';

function makeStar(ch) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'dn-star');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const desc = document.createElementNS(ns, 'desc');
  desc.textContent = ch; // (le caractère d'origine : textContent inchangé)
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', STAR_PATH);
  svg.append(desc, path);
  return svg;
}

/** Remplace les ⭐ des nœuds texte de `root` (hors SVG et champs de saisie) par des étoiles SVG. */
export function starify(root) {
  if (!root || root.nodeType !== 1 && root.nodeType !== 11) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (STAR_RE.test(n.nodeValue) && !n.parentNode?.closest?.('svg, textarea, input, script, style') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  const found = [];
  while (walker.nextNode()) found.push(walker.currentNode);
  for (const n of found) {
    const frag = document.createDocumentFragment();
    const re = new RegExp(STAR_RE.source, 'g');
    let last = 0, m;
    while ((m = re.exec(n.nodeValue))) {
      if (m.index > last) frag.append(document.createTextNode(n.nodeValue.slice(last, m.index)));
      frag.append(makeStar(m[0]));
      last = m.index + m[0].length;
    }
    if (last < n.nodeValue.length) frag.append(document.createTextNode(n.nodeValue.slice(last)));
    n.parentNode?.replaceChild(frag, n);
  }
}

/** Surveille `root` : tout ⭐ qui apparaît devient une étoile SVG. Renvoie une fonction qui arrête la surveillance. */
export function observeStars(root = document.body) {
  starify(root);
  const obs = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') { if (STAR_RE.test(m.target.nodeValue ?? '')) starify(m.target.parentNode); continue; }
      for (const n of m.addedNodes) {
        if (n.nodeType === 3) { if (STAR_RE.test(n.nodeValue)) starify(n.parentNode); }
        else if (n.nodeType === 1 && STAR_RE.test(n.textContent ?? '')) starify(n);
      }
    }
  });
  obs.observe(root, { childList: true, characterData: true, subtree: true });
  return () => obs.disconnect();
}
