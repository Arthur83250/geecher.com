<?php
/** En-tête fixe du site. Variable facultative : $navCurrent ('home' ou 'games') pour surligner le lien actif. */
$navCurrent = $navCurrent ?? '';
$current = static fn (string $name): string => $navCurrent === $name ? ' aria-current="page"' : '';
?>
<header class="site-header">
  <nav class="site-nav" aria-label="Navigation principale">
    <a class="site-logo" href="/" aria-label="geecher.com, accueil"><img src="/assets/img/logo.png" alt="" width="47" height="46"></a>
    <a href="/"<?= $current('home') ?>>Accueil</a>
    <a href="/#jeux"<?= $current('games') ?>>Jeux</a>
  </nav>
</header>
