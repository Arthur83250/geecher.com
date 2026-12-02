<?php
declare(strict_types=1);

/** L'agence qui a créé le site et ses jeux (pied de page, accueil, mentions légales, données structurées). */
const AGENCY_NAME = 'Arthur Conception';
const AGENCY_URL = 'https://www.arthurconception.fr';

/** Données structurées schema.org (JSON-LD) : à placer dans la page telles quelles. */
function json_ld(array $data): string
{
    return '<script type="application/ld+json">'
        . json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_THROW_ON_ERROR)
        . '</script>';
}

/** Échappe une chaîne pour l'afficher dans du HTML (toujours l'utiliser pour du texte variable). */
function e(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/**
 * Affiche une vue de app/views/ puis termine la requête.
 * Le nom de la vue est toujours choisi par le code (routes.php), jamais par l'URL.
 */
function render_view(string $view, array $vars = []): never
{
    $file = APP_DIR . '/views/' . $view . '.php';

    if (!is_file($file) || !is_readable($file)) {
        error_log('Router: vue introuvable : ' . $view);
        http_response_code(500);
        exit('Erreur interne');
    }

    header('Content-Type: text/html; charset=utf-8');
    extract($vars, EXTR_SKIP);
    require $file;
    exit;
}

/** Liste des jeux du site (voir app/games.php), chargée une seule fois. */
function games(): array
{
    static $games = null;
    return $games ??= require APP_DIR . '/games.php';
}
