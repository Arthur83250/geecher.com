<?php
/**
 * Page de création d'un salon pour un jeu.
 * @var string $gameId  identifiant du jeu (déjà validé par le routeur)
 * @var array  $game    fiche du jeu (app/games.php)
 */
$title = $game['title'] . ' - geecher.com';
$navCurrent = 'games';
$scripts = ['/assets/js/home.js'];
require __DIR__ . '/partials/head.php';
?>
<main class="card" id="game-home" data-game="<?= e($gameId) ?>">
  <p class="back"><a href="/#jeux">&larr; Tous les jeux</a></p>
  <h1><?= e($game['title']) ?></h1>
  <p class="lead"><?= e($game['lead']) ?></p>

  <form id="create-form" autocomplete="off">
    <label for="name">Pseudo (facultatif)</label>
    <input id="name" name="name" type="text" maxlength="16" placeholder="Un pseudo aléatoire sera choisi">
    <button id="create-button" type="submit">Créer un salon</button>
  </form>

  <p id="form-message" class="error" role="alert"></p>
</main>
<?php
require __DIR__ . '/partials/foot.php';
