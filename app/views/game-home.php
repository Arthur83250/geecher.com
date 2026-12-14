<?php
/**
 * Page d'un jeu. Étape 650 : le joueur choisit d'abord son MODE DE JEU —
 *   Solo : contre des IA, sans salon (le moteur tourne dans le navigateur : rien sur le serveur) ;
 *   Multijoueur : un salon sur le serveur, dont on partage le lien.
 * @var string $gameId  identifiant du jeu (déjà validé par le routeur)
 * @var array  $game    fiche du jeu (app/games.php)
 */
$title = $game['title'] . ' - geecher.com';
$navCurrent = 'games';
$scripts = ['/assets/js/home.js'];
$base = game_url($gameId);
$biome = isset($game['biome']) ? (biomes()[$game['biome']] ?? null) : null;
$solo = !empty($game['solo']);
$maxBots = max(1, ($game['players'] ?? 2) - 1);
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
<?php if ($solo): ?>
      <div class="mode-card">
        <h2>Solo</h2>
        <p class="muted">Seul contre des IA. La partie tourne dans ton navigateur : pas de salon.</p>
        <div class="row mode-options">
          <label>IA adverses
            <select id="solo-bots" aria-label="Nombre d'IA adverses">
<?php for ($k = 1; $k <= $maxBots; $k++): ?>
              <option value="<?= $k ?>"<?= $k === min(3, $maxBots) ? ' selected' : '' ?>><?= $k ?></option>
<?php endfor; ?>
            </select>
          </label>
          <label>Niveau
            <select id="solo-level" aria-label="Niveau des IA">
              <option value="easy">Facile</option>
              <option value="normal" selected>Normal</option>
              <option value="hard">Difficile</option>
            </select>
          </label>
        </div>
        <button id="solo-button" type="button">Solo</button>
      </div>
<?php endif; ?>
      <div class="mode-card">
        <h2>Multijoueur</h2>
        <p class="muted">Un salon en ligne : partage son lien et jouez ensemble<?= isset($game['players']) ? ', jusqu\'à ' . (int) $game['players'] . ' joueurs' : '' ?>.</p>
        <button id="create-button" type="submit">Multijoueur</button>
      </div>
    </fieldset>
  </form>

  <p id="form-message" class="error" role="alert"></p>
</main>
<?php
require __DIR__ . '/partials/foot.php';
