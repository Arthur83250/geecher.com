<?php
declare(strict_types=1);

/**
 * Registre des jeux du site : sert à la page d'accueil, aux pages des Biomes, aux routes et aux pages de jeu.
 *
 * Pour ajouter un jeu :
 *   1. une entrée ici — 'biome' => '<identifiant>' s'il appartient à un Biome (app/biomes.php) : son adresse est alors
 *      /<biome>/<jeu> ; sans Biome : /<jeu> ;
 *   2. une entrée dans server/src/engine/games.js (même identifiant), puis node server/tools/sync-engine.js ;
 *   3. un dossier www/assets/js/games/<identifiant>/ et une ligne dans www/assets/js/games/registry.js ;
 *   4. (facultatif) une vignette : 'image' => '/assets/img/<identifiant>.jpg' ici, ou une classe CSS .thumb-<identifiant> dans style.css ;
 *      et l'image du grand cadre 16:9 : 'cover' => '/assets/img/<identifiant>-cover.jpg' (1920 × 1080).
 *
 * L'identifiant n'utilise que a-z, 0-9 et "-" : il sert directement dans l'URL.
 * 'kind' : '3d' (scène Three.js : l'import map est ajoutée à la page du salon) ou 'blank' (page sans 3D).
 * 'solo' : true si le jeu se joue aussi seul, contre des IA, sans serveur (étape 650 : le moteur tourne dans le navigateur).
 */
return [
    // Labyrinthe : mis de côté (plus affiché sur l'accueil). Pour le remettre, retirer les commentaires ci-dessous.
    // 'labyrinthe' => [
    //     'title'   => 'Labyrinthe',
    //     'summary' => 'Trouve la clé jaune dans un labyrinthe 3D tiré au hasard, puis fonce vers la porte de sortie.',
    //     'lead'    => 'Crée un salon, partage le lien, et lancez-vous à 4 maximum dans le labyrinthe.',
    //     'tags'    => ['3D', '1 à 4 joueurs'],
    //     'players' => 4,
    //     'kind'    => '3d',
    // ],
    'guerre-des-dieux-rois' => [ // (étape 650 : l'ancien jeu « Abondance » — Abondance est désormais son Biome)
        'title'   => 'Guerre des Dieux-Rois',
        'biome'   => 'abondance',
        'summary' => 'Exploitez les ressources de l\'île pour gagner en puissance et détruire vos adversaires.',
        'lead'    => 'Incarne un Dieu-Roi : exploite les ressources de l\'île pour gagner en puissance et détruire tes adversaires. Seul contre des IA, ou jusqu\'à 6 joueurs en multijoueur.',
        'tags'    => ['3D', 'Solo', '1 à 6 joueurs', 'Chacun pour soi'], // pastilles des cartes
        'players' => 6,  // joueurs au plus (données structurées)
        'kind'    => '3d',
        'solo'    => true,
        'image'   => '/assets/img/abondance.jpg?v=113',
        'cover'   => '/assets/img/abondance-cover.jpg?v=2',
    ],
];
