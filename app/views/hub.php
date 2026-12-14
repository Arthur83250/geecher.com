<?php
/**
 * Page d'accueil. Étape 650 : la grille des BIOMES (app/biomes.php) — chacun mène à sa page, qui liste ses jeux —,
 * puis les jeux hors Biome (app/games.php), qui mènent directement à leur page.
 */
$title = 'geecher.com - Jeux en ligne';
$navCurrent = 'home';
$mainClass = 'wide';
$bodyClass = 'home';
require __DIR__ . '/partials/head.php';

$agency = ['@type' => 'Organization', 'name' => AGENCY_NAME, 'url' => AGENCY_URL];
?>
<section id="jeux" class="hub">
  <h1>Jeux</h1>
  <p class="lead">Choisis un Biome puis un de ses jeux : en solo contre des IA, ou en multijoueur dans un salon partagé par un simple lien.</p>

  <div class="games-grid">
<?php
// Les Biomes d'abord (lien : /<biome>), puis les jeux sans Biome (lien : leur page)
$cards = [];
foreach (biomes() as $id => $biome) $cards[$id] = $biome + ['url' => '/' . $id, 'kicker' => 'Biome'];
foreach (games() as $id => $game) if (empty($game['biome'])) $cards[$id] = $game + ['url' => game_url($id)];
?>
<?php foreach ($cards as $id => $game): ?>
<?php
    // Étape 261 : cadre 16:9 — l'image de couverture (`cover`, si le fichier existe) remplit tout le cadre ; sinon la vignette
    $cover = $game['cover'] ?? null;
    $coverFile = $cover ? __DIR__ . '/../../www' . parse_url($cover, PHP_URL_PATH) : null;
    $img = ($coverFile && is_file($coverFile)) ? $cover : ($game['image'] ?? null);
    $url = $game['url'];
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
<?php if (isset($game['kicker'])): ?>
        <p class="biome-kicker"><?= e($game['kicker']) ?></p>
<?php endif; ?>
        <h2><a href="<?= e($url) ?>"><?= e($game['title']) ?></a></h2>
        <p class="game-feature-summary"><?= e($game['summary']) ?></p>
        <div class="game-meta">
<?php foreach ($game['tags'] ?? [] as $tag): ?>
          <span class="tag"><?= e($tag) ?></span>
<?php endforeach; ?>
        </div>
        <a class="btn game-feature-play" href="<?= e($url) ?>"><?= isset($game['kicker']) ? 'Découvrir' : 'Jouer' ?></a>
        <p class="game-credit">Jeu entièrement conçu par <a href="<?= e(AGENCY_URL) ?>" target="_blank" rel="noopener"><?= e(AGENCY_NAME) ?></a> : modélisation 3D, sound design, effets graphiques et shaders.</p>
      </div>
    </article>
<?php endforeach; ?>
  </div>
</section>
<?php
// Données structurées : chaque jeu, avec Arthur Conception comme créateur et éditeur
$base = 'https://' . ($_SERVER['HTTP_HOST'] ?? 'geecher.com');
$items = [];
$pos = 0;
foreach (games() as $id => $game) {
    $items[] = [
        '@type' => 'ListItem',
        'position' => ++$pos,
        'item' => array_filter([
            '@type' => 'VideoGame',
            'name' => $game['title'],
            'description' => $game['summary'],
            'url' => $base . game_url($id),
            'image' => isset($game['cover']) ? $base . $game['cover'] : null,
            'genre' => 'Stratégie',
            'playMode' => !empty($game['solo']) ? ['SinglePlayer', 'MultiPlayer'] : 'MultiPlayer',
            'numberOfPlayers' => isset($game['players']) ? ['@type' => 'QuantitativeValue', 'minValue' => 1, 'maxValue' => $game['players']] : null,
            'gamePlatform' => 'Navigateur web',
            'applicationCategory' => 'Game',
            'operatingSystem' => 'Tous (navigateur web)',
            'offers' => ['@type' => 'Offer', 'price' => 0, 'priceCurrency' => 'EUR'],
            'creator' => $agency,
            'author' => $agency,
            'publisher' => $agency,
        ]),
    ];
}
echo json_ld(['@context' => 'https://schema.org', '@type' => 'ItemList', 'itemListElement' => $items]), "\n";

$scripts = ['/assets/js/site-stats.js']; // (étape 458 : joueurs en ligne et salons ouverts, en haut à droite)
require __DIR__ . '/partials/foot.php';
