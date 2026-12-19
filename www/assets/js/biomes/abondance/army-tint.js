// Étape 793 : les COULEURS PAR SOMMET des soldats détaillés (WARRIOR_HD, warrior-hd-model.js). Chaque sommet porte
// aTint = (r, g, b, reflet) : sa couleur (linéaire, ombre cuite comprise) et la part de reflet (1 : métal ; ~0 : peau, tissu,
// cuir). Le matériau garde sa couleur de base (bronze, peau…) : tant qu'elle n'a pas changé, c'est aTint qui colore ; si on la
// change (mise en évidence, fantôme), la couleur du matériau reprend le dessus. Sans aTint (anciens modèles,
// valeur par défaut (0, 0, 0, 1)) : rien ne change. Obscur (dark) : les couleurs passent dans un dégradé violet sombre, d'après
// leur clarté (le métal un peu plus clair et plus violet).

/** Ajoute la lecture de aTint à un matériau (après addWalk : son onBeforeCompile est gardé et appelé d'abord). */
export function addTint(material, dark = false) {
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey;
  const base = { value: material.color.clone() };
  material.userData.tintBase = base;
  material.onBeforeCompile = function (shader, renderer) {
    prev?.call(this, shader, renderer);
    shader.uniforms.uTintBase = base;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aTint;\nvarying vec4 vTint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = aTint;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vTint;\nuniform vec3 uTintBase;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float tintOn = step(0.0001, vTint.r + vTint.g + vTint.b);
        vec3 tintC = vTint.rgb;
        ${dark ? `{
          float L = dot(tintC, vec3(0.2126, 0.7152, 0.0722));
          float k = clamp(pow(L * 2.6, 0.7), 0.0, 1.4);
          tintC = mix(vec3(0.012, 0.006, 0.03), vec3(0.16, 0.09, 0.34), k) * (1.0 + 0.6 * vTint.a);
        }` : ''}
        bool tintSame = distance(diffuse, uTintBase) < 0.002;
        if (tintOn > 0.5) diffuseColor.rgb = tintSame ? tintC : diffuseColor.rgb;
        float tintSpec = tintOn > 0.5 ? vTint.a : 1.0;`)
      .replace('#include <aomap_fragment>', 'reflectedLight.directSpecular *= tintSpec;\n#include <aomap_fragment>');
  };
  material.customProgramCacheKey = function () { return `${prevKey?.call(this) ?? ''}|tint${dark ? '-dark' : ''}`; };
  material.needsUpdate = true;
  return material;
}

