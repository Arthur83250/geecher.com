<?php
declare(strict_types=1);

/**
 * Registre des jeux du site : sert à la page d'accueil (grille), aux routes (/<jeu>, /<jeu>/salon/<code>)
 * et aux pages de création de salon.
 *
 * Pour ajouter un jeu :
 *   1. une entrée ici ;
 *   2. une entrée dans server/src/games.js (même identifiant) ;
 *   3. un dossier www/assets/js/games/<identifiant>/ et une ligne dans www/assets/js/games/registry.js ;
 *   4. (facultatif) une vignette : 'image' => '/assets/img/<identifiant>.jpg' ici, ou une classe CSS .thumb-<identifiant> dans style.css ;
 *      et l'image du grand cadre 16:9 de l'accueil : 'cover' => '/assets/img/<identifiant>-cover.jpg' (1920 × 1080).
 *
 * L'identifiant n'utilise que a-z, 0-9 et "-" : il sert directement dans l'URL.
 * 'kind' : '3d' (scène Three.js : l'import map est ajoutée à la page du salon) ou 'blank' (page sans 3D).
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
    'abondance' => [
        'title'   => 'Abondance',
        'summary' => 'Exploitez les ressources de l\'île pour gagner en puissance et détruire vos adversaires.',
        'lead'    => 'Crée un salon, partage le lien, et affrontez-vous à 6 maximum : exploitez les ressources de l\'île pour gagner en puissance et détruire vos adversaires.',
        'tags'    => ['3D', '1 à 6 joueurs', 'Chacun pour soi'], // pastilles de la carte de l'accueil
        'players' => 6,  // joueurs au plus (données structurées de l'accueil)
        'kind'    => '3d',
        'image'   => '/assets/img/abondance.jpg?v=113', // vignette de la page d'accueil (facultatif)
        'cover'   => '/assets/img/abondance-cover.jpg?v=2', // (étape 261) image du grand cadre 16:9 de l'accueil : 1920 × 1080 conseillé (sinon : la vignette)
    ],
];
