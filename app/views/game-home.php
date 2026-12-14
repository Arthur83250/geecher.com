<?php
/**
 * Page d'un jeu. Étape 650 : le joueur choisit d'abord son MODE DE JEU —
 *   Solo : contre des IA, sans salon (le moteur tourne dans le navigateur : rien sur le serveur) — le nombre d'IA et leur
 *          niveau se choisissent ensuite, sur l'écran de la partie (une IA par place libre) ;
 *   Multijoueur : un salon sur le serveur, dont on partage le lien.
 * @var string $gameId  identifiant du jeu (déjà validé par le routeur)
 * @var array  $game    fiche du jeu (app/games.php)
 */
$title = $game['title'] . ' - geecher.com';
$scripts = ['/assets/js/home.js', '/assets/js/site-stats.js']; // (joueurs en ligne et salons ouverts, en haut à droite)
$base = game_url($gameId);
$biome = isset($game['biome']) ? (biomes()[$game['biome']] ?? null) : null;
$solo = !empty($game['solo']);
require __DIR__ . '/partials/head.php';
?>
<main class="card" id="game-home" data-game="<?= e($gameId) ?>" data-base="<?= e($base) ?>">
<?php if ($biome): ?>
  <p class="back"><a href="/<?= e($game['biome']) ?>">&larr; Biome <?= e($biome['title']) ?></a></p>
<?php else: ?>
  <p class="back"><a href="/#jeux">&larr; Tous les jeux</a></p>
<?php endif; ?>
  <h1><?= e($game['title']) ?></h1>
  <p class="lead"><?= e($game['lead']) ?></p>

  <form id="create-form" autocomplete="off">
    <label for="name">Pseudo (facultatif)</label>
    <input id="name" name="name" type="text" maxlength="16" placeholder="Un pseudo aléatoire sera choisi">

    <fieldset class="mode-choice">
      <legend>Mode de jeu</legend>
      <div class="mode-buttons">
<?php if ($solo): ?>
        <button id="solo-button" type="button">Solo</button>
<?php endif; ?>
        <button id="create-button" type="submit">Multijoueur</button>
      </div>
    </fieldset>
  </form>

  <p id="form-message" class="error" role="alert"></p>
</main>
<?php
require __DIR__ . '/partials/foot.php';
