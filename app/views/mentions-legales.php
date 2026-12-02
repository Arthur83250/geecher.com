<?php
$title = 'Mentions légales - geecher.com';
require __DIR__ . '/partials/head.php';
?>
<main class="card legal">
  <h1>Mentions légales</h1>

  <h2>Éditeur du site</h2>
  <p>Arthur Conception<br>SIREN 983 228 693</p>

  <h2>Conception et réalisation</h2>
  <p>Le site geecher.com a été conçu et développé de A à Z, entièrement sur mesure, par <a href="<?= e(AGENCY_URL) ?>" target="_blank" rel="noopener"><?= e(AGENCY_NAME) ?>, agence de création digitale</a>.</p>
  <p>Les jeux présents sur ce site sont eux aussi créés dans leur entièreté par Arthur Conception : modélisation 3D, sound design, effets graphiques, animations, shaders… Tout est imaginé et réalisé sur mesure.</p>

  <h2>Hébergeur</h2>
  <p>OVH Groupe SAS - Roubaix</p>

  <h2>Propriété intellectuelle</h2>
  <p>Tous les contenus présents sur ce site sont protégés par le droit d'auteur et ne peuvent être reproduits sans autorisation.</p>

  <h2>Conditions générales d'utilisation</h2>
  <p>L'accès et l'utilisation de ce site impliquent l'acceptation de nos conditions générales d'utilisation.</p>

  <h2>Données personnelles</h2>
  <p>Nous nous engageons à protéger vos données personnelles. Vous pouvez consulter notre politique de confidentialité pour plus d'informations.</p>

  <h2>Cookies</h2>
  <p>Ce site n'utilise pas de cookies pour le moment, mais nous pourrions en intégrer à l'avenir.</p>

  <h2>Liens externes</h2>
  <p>Ce site peut contenir des liens vers d'autres sites. Nous ne sommes pas responsables du contenu de ces sites.</p>

  <h2>Responsabilité</h2>
  <p>Nous ne saurions être tenus responsables des dommages directs ou indirects résultant de l'utilisation de ce site.</p>

  <a class="btn" href="/">Retour à l'accueil</a>
</main>
<?php
require __DIR__ . '/partials/foot.php';
