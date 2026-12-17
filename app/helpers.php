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

/**
 * Étape 750 : les pastilles d'une carte de jeu — seulement les supports compatibles ('devices' dans app/games.php), chacune
 * avec son icône.
 */
function device_tags(array $game): string
{
    static $devices = [
        'ordinateur' => ['Ordinateur', 'ordinateur', '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>'],
        'tablette'   => ['Tablette', 'tablette', '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M11 18.5h2"/>'],
        'mobile'     => ['Mobile', 'mobile', '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>'],
    ];
    $html = '';
    foreach ($game['devices'] ?? [] as $d) {
        if (!isset($devices[$d])) continue;
        [$label, $lower, $icon] = $devices[$d]; // (le libellé en minuscules, écrit tel quel : pas besoin de l'extension mbstring)
        $html .= '          <span class="tag tag-device" title="Compatible ' . e($lower) . '">'
            . '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' . $icon . '</svg>'
            . e($label) . "</span>\n";
    }
    return $html;
}

/** Liste des jeux du site (voir app/games.php), chargée une seule fois. */
function games(): array
{
    static $games = null;
    return $games ??= require APP_DIR . '/games.php';
}

/** Étape 650 : liste des Biomes (voir app/biomes.php), chargée une seule fois. */
function biomes(): array
{
    static $biomes = null;
    return $biomes ??= require APP_DIR . '/biomes.php';
}

/** Les jeux d'un Biome, dans l'ordre de app/games.php : identifiant => fiche. */
function biome_games(string $biomeId): array
{
    return array_filter(games(), fn (array $g) => ($g['biome'] ?? null) === $biomeId);
}

/** L'adresse de la page d'un jeu : /<biome>/<jeu>, ou /<jeu> pour un jeu sans Biome. */
function game_url(string $gameId): string
{
    $biome = games()[$gameId]['biome'] ?? null;
    return $biome ? '/' . $biome . '/' . $gameId : '/' . $gameId;
}
