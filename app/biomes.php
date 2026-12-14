<?php
declare(strict_types=1);

/**
 * Étape 650 : les BIOMES de geecher.com. Un Biome est un univers (ses assets 3D, ses animations, ses shaders, ses règles) dans
 * lequel se jouent PLUSIEURS jeux : sa page (/<biome>) les présente ; chaque jeu a sa page (/<biome>/<jeu>).
 *
 * Pour ajouter un Biome :
 *   1. une entrée ici (l'identifiant sert dans l'URL : a-z, 0-9 et "-") ;
 *   2. sa base commune : www/assets/js/biomes/<identifiant>/ (rendu, assets) et server/src/biomes/<identifiant>/ (règles) ;
 *   3. ses jeux : 'biome' => '<identifiant>' dans app/games.php.
 */
return [
    'abondance' => [
        'title'   => 'Abondance',
        'summary' => 'Une île flottante, ses ressources, ses monuments et ses Dieux-Rois : l\'univers d\'Abondance et ses jeux.',
        'lead'    => 'L\'île d\'Abondance flotte dans le vide. Ses forêts, ses mines et ses cristaux font la puissance de ceux qui les exploitent, et les Dieux-Rois s\'y affrontent. Choisis un jeu de ce Biome.',
        'tags'    => ['3D', 'Stratégie'],
        'image'   => '/assets/img/abondance.jpg?v=113',
        'cover'   => '/assets/img/abondance-cover.jpg?v=2',
    ],
];
