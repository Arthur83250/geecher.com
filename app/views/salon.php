<?php
/**
 * @var ?string $roomCode code du salon, déjà validé par le routeur (null : partie solo)
 * @var bool    $solo     étape 650 : partie SOLO — contre des IA, le moteur tourne dans le navigateur (pas de salon sur le serveur)
 * @var string $gameId    identifiant du jeu (déjà validé par le routeur)
 * @var array  $game      fiche du jeu (app/games.php)
 */
$solo = $solo ?? false;
$base = game_url($gameId);
$title = ($solo ? 'Partie solo' : 'Salon ' . $roomCode) . ' - ' . $game['title'] . ' - geecher.com';
$noindex = true;
$navCurrent = 'games';
$importmap = [];
if ($game['kind'] === '3d') { // les bibliothèques 3D ne sont déclarées que pour les jeux qui s'en servent
    $importmap = [
        'three' => '/assets/js/lib/three/three.module.js',
        '@dimforge/rapier3d-compat' => '/assets/js/lib/rapier/rapier.mjs',
    ];
}
$scripts = ['/assets/js/salon.js'];
require __DIR__ . '/partials/head.php';
?>
<main class="card" id="salon" data-room-code="<?= e($roomCode ?? '') ?>" data-game="<?= e($gameId) ?>" data-base="<?= e($base) ?>" data-kind="<?= e($game['kind']) ?>"<?= $solo ? ' data-solo="1"' : '' ?>>
<?php if ($solo): ?>
  <h1>Partie solo</h1>
<?php else: ?>
  <h1>Salon <span class="code"><?= e($roomCode) ?></span></h1>
<?php endif; ?>
  <p class="muted game-name"><?= e($game['title']) ?></p>

  <p id="status" class="status" role="status" aria-live="polite"><?= $solo ? 'Préparation de la partie…' : 'Connexion au serveur…' ?></p>
  <p id="message" class="error" role="alert" hidden></p>

  <!-- Invité : choisit un pseudo (facultatif) puis rejoint -->
  <section id="join-panel" hidden>
    <form id="join-form" autocomplete="off">
      <label for="join-name">Pseudo (facultatif)</label>
      <input id="join-name" type="text" maxlength="16" placeholder="Un pseudo aléatoire sera choisi">
      <button id="join-button" type="submit">Rejoindre le salon</button>
    </form>
  </section>

  <!-- Lobby -->
  <section id="lobby" hidden>
    <p id="result" class="result" role="status" hidden></p>
    <div id="share-block"<?= $solo ? ' hidden' : '' ?>>
      <label for="share-link">Lien à partager</label>
      <div class="row">
        <input id="share-link" type="text" readonly value="">
        <button id="copy-link" type="button">Copier</button>
      </div>
    </div>

    <h2>Joueurs <span id="player-count" class="muted"></span></h2>
    <ul id="players" class="players"></ul>

    <form id="rename-form" class="row" autocomplete="off">
      <input id="rename-input" type="text" maxlength="16" aria-label="Ton pseudo">
      <button type="submit" class="secondary">Renommer</button>
    </form>

    <button id="start" type="button" hidden>Lancer la partie</button>
    <p id="waiting" class="muted" hidden>En attente de l'hôte pour lancer la partie…</p>
    <button id="leave" type="button" class="secondary"><?= $solo ? 'Quitter' : 'Quitter le salon' ?></button>
  </section>

  <!-- Partie en cours, sans vue 3D (par exemple si WebGL est indisponible) -->
  <section id="game" hidden>
    <h2>Partie en cours</h2>
    <p id="countdown" class="lead"></p>
    <button id="end-game" type="button" class="secondary" hidden>Terminer la partie</button>
  </section>

  <p class="note"><a href="<?= e($base) ?>"><?= $solo ? 'Changer de mode de jeu' : 'Créer un autre salon' ?></a> · <a href="<?= isset($game['biome']) ? '/' . e($game['biome']) : '/#jeux' ?>"><?= isset($game['biome']) ? 'Les jeux du Biome' : 'Tous les jeux' ?></a></p>
</main>

<!-- Vue 3D plein écran, affichée pendant la partie -->
<div id="game-view" class="game-view" hidden>
  <div id="game-stage" class="game-stage"></div>
  <div class="game-actions">
    <!-- Étape 530 : une porte de sortie — ouvre, au centre, le menu « Terminer la partie » / « Quitter le salon » -->
    <button id="game-exit" type="button" class="secondary game-exit-btn" title="Quitter" aria-label="Quitter" aria-haspopup="dialog" aria-expanded="false"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M13 3.5H6.5a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1H13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 3.5l5 1.6v13.8l-5 1.6z" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="15.3" cy="12" r="1" fill="currentColor"/></svg></button>
  </div>
  <div id="game-exit-menu" class="game-exit-menu" hidden>
    <div class="game-exit-box" role="dialog" aria-label="Quitter">
      <p class="game-exit-title">Quitter</p>
      <button id="game-end" type="button" class="secondary" hidden>Terminer la partie</button>
      <button id="game-leave" type="button" class="secondary"><?= $solo ? 'Quitter la partie' : 'Quitter le salon' ?></button>
      <button id="game-exit-cancel" type="button" class="game-exit-cancel">Annuler</button>
    </div>
  </div>
</div>
<?php
require __DIR__ . '/partials/foot.php';
