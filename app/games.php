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
 * 'devices' : les supports compatibles, en pastilles sur les cartes — 'ordinateur', 'tablette', 'mobile' (étape 750).
 * 'solo' : true si le jeu se joue aussi seul, contre des IA, sans serveur (étape 650 : le moteur tourne dans le navigateur).
 */
return [
    'guerre-des-dieux-rois' => [ // (étape 650 : l'ancien jeu « Abondance » — Abondance est désormais son Biome)
        'title'   => 'Guerre des Dieux-Rois',
        'biome'   => 'abondance',
        'summary' => 'Exploitez les ressources de l\'île pour gagner en puissance et détruire vos adversaires.',
        'lead'    => 'Incarne un Dieu-Roi : exploite les ressources de l\'île pour gagner en puissance et détruire tes adversaires. Seul contre des IA, ou jusqu\'à 5 joueurs en multijoueur.',
        'devices' => ['ordinateur'], // pastilles des cartes : les supports compatibles (étape 750)
        'players' => 6,  // joueurs au plus (données structurées)
        'kind'    => '3d',
        'solo'    => true,
        'image'   => '/assets/img/abondance.jpg?v=113',
        'cover'   => '/assets/img/guerre-des-dieux-rois-cover.jpg?v=1', // (sa miniature : LORE/GRAPHICAL/Abondance/background-cover.png)
    ],
    'le-grand-pillage' => [ // (étape 652 : le deuxième jeu du Biome Abondance — une carte générée ; étape 653 : une tourelle mobile pilotée)
        'title'   => 'Tourelle shoot', // (étape 666 : l'ancien « Le Grand Pillage »)
        'biome'   => 'abondance',
        'summary' => 'Une île tirée au hasard, une tourelle mobile à piloter.',
        'lead'    => 'Une île nouvelle à chaque partie : pilote ta tourelle mobile au clavier, vise à la souris et tire. Seul, ou de 2 à 5 joueurs en multijoueur.',
        'devices' => ['ordinateur', 'tablette'], // (étape 750 : le joystick et les boutons tactiles)
        'players' => 5,
        'kind'    => '3d',
        'solo'    => true,
        'image'   => '/assets/img/abondance/tourelle-shoot/chargement.jpg?v=1', // (étape 666 : LORE/GRAPHICAL/Abondance/tourelle-shoot.png)
        'cover'   => '/assets/img/tourelle-shoot-cover.jpg?v=1',
    ],
];
