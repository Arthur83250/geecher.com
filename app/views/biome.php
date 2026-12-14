<?php
/**
 * Étape 650 : la page d'un BIOME — son univers, et la liste de ses jeux.
 * @var string $biomeId     identifiant du Biome (déjà validé par le routeur)
 * @var array  $biome       fiche du Biome (app/biomes.php)
 * @var array  $biomeGames  ses jeux : identifiant => fiche (app/games.php)
 */
$title = $biome['title'] . ' - geecher.com';
$mainClass = 'wide';
$scripts = ['/assets/js/site-stats.js']; // (joueurs en ligne et salons ouverts, en haut à droite)
require __DIR__ . '/partials/head.php';
?>
<section class="hub biome" id="biome" data-biome="<?= e($biomeId) ?>">
  <p class="back"><a href="/#jeux">&larr; Tous les Biomes</a></p>
  <p class="biome-kicker">Biome</p>
  <h1><?= e($biome['title']) ?></h1>
  <p class="lead"><?= e($biome['lead']) ?></p>

  <h2 class="biome-games-title">Les jeux du Biome</h2>
  <div class="games-grid">
<?php foreach ($biomeGames as $id => $game): ?>
<?php
    $cover = $game['cover'] ?? null;
    $coverFile = $cover ? __DIR__ . '/../../www' . parse_url($cover, PHP_URL_PATH) : null;
    $img = ($coverFile && is_file($coverFile)) ? $cover : ($game['image'] ?? null);
    $url = game_url($id);
?>
    <article class="game-card game-feature">
      <a class="game-feature-media" href="<?= e($url) ?>" aria-label="Jouer à <?= e($game['title']) ?>">
<?php if ($img): ?>
        <img class="game-hero-img" src="<?= e($img) ?>" alt="" loading="lazy">
<?php else: ?>
        <div class="game-hero-img thumb-<?= e($id) ?>" aria-hidden="true"></div>
<?php endif; ?>
        <span class="game-hero-play" aria-hidden="true">Jouer</span>
      </a>
      <div class="game-feature-info">
        <h2><a href="<?= e($url) ?>"><?= e($game['title']) ?></a></h2>
        <p class="game-feature-summary"><?= e($game['summary']) ?></p>
        <div class="game-meta">
<?php foreach ($game['tags'] ?? [] as $tag): ?>
          <span class="tag"><?= e($tag) ?></span>
<?php endforeach; ?>
        </div>
        <a class="btn game-feature-play" href="<?= e($url) ?>">Jouer</a>
      </div>
    </article>
<?php endforeach; ?>
  </div>
</section>
<?php
require __DIR__ . '/partials/foot.php';
