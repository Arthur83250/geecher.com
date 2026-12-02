<?php
declare(strict_types=1);

/**
 * Routes fixes : chemin (sans slash initial ni final) => vue dans app/views/
 * La route '' est la page d'accueil (le hub de jeux).
 * Les routes à motif (/<jeu> et /<jeu>/salon/<code>) sont dans www/index.php,
 * à partir de la liste des jeux de app/games.php.
 */
return [
    '' => 'hub',
    'mentions-legales' => 'mentions-legales',
];
