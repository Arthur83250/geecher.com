<?php
declare(strict_types=1);

/**
 * Routeur unique de geecher.com.
 * Apache (.htaccess) envoie ici toute URL qui n'est pas un fichier réel.
 * Le code PHP privé (routes, vues) vit dans ../app, hors de la racine web.
 */

const APP_DIR = __DIR__ . '/../app';

require APP_DIR . '/helpers.php';

// Seules les méthodes de lecture sont acceptées (le temps réel passe par /ws)
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method !== 'GET' && $method !== 'HEAD') {
    header('Allow: GET, HEAD');
    http_response_code(405);
    exit('Method Not Allowed');
}

$rawPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if (!is_string($rawPath)) {
    http_response_code(400);
    exit('Bad Request');
}

// On décode d'abord, puis on vérifie : %2e%2e et autres variantes sont ainsi captés
$uri = trim(rawurldecode($rawPath), '/');

// Sécurité : bloquer les tentatives de path traversal et les caractères suspects
if (str_contains($uri, '..') || str_contains($uri, "\0") || str_contains($uri, '\\')) {
    error_log('Router: chemin suspect refusé : ' . bin2hex($rawPath));
    http_response_code(400);
    exit('Bad Request');
}

// Redirections 301 des anciennes URLs (voir app/redirects.php)
$redirects = require APP_DIR . '/redirects.php';
if (isset($redirects[$uri])) {
    header('Location: /' . $redirects[$uri], true, 301);
    exit;
}

// Anciens noms de jeux : /damnation/salon/<code> -> /abondance/salon/<code> (liens de salon déjà partagés)
$renamedGames = ['damnation' => 'abondance'];
if (preg_match('#^([a-z0-9-]{1,32})/salon/([A-Za-z0-9]{8})$#', $uri, $matches) && isset($renamedGames[$matches[1]])) {
    header('Location: /' . $renamedGames[$matches[1]] . '/salon/' . $matches[2], true, 301);
    exit;
}

// Routes fixes (voir app/routes.php)
$routes = require APP_DIR . '/routes.php';
if (isset($routes[$uri])) {
    render_view($routes[$uri]);
}

// Pages de jeu. Le nom du jeu est validé par la liste de app/games.php, jamais utilisé tel quel.
$games = games();
$slug = '[a-z0-9-]{1,32}';

// /<jeu> : page de création d'un salon
if (preg_match('#^(' . $slug . ')$#', $uri, $matches) && isset($games[$matches[1]])) {
    render_view('game-home', ['gameId' => $matches[1], 'game' => $games[$matches[1]]]);
}

// /<jeu>/salon/<code de 8 caractères>
// Alphabet sans caractères ambigus : ni I, L, O, ni 0, 1
// PHP ne vérifie pas que le salon existe : c'est le client qui le demande à Node.
if (preg_match('#^(' . $slug . ')/salon/([A-Za-z0-9]{8})$#', $uri, $matches) && isset($games[$matches[1]])) {
    $code = strtoupper($matches[2]);

    if (preg_match('/^[A-HJKMNP-Z2-9]{8}$/', $code)) {
        if ($code !== $matches[2]) {
            header('Location: /' . $matches[1] . '/salon/' . $code, true, 301);
            exit;
        }
        render_view('salon', ['gameId' => $matches[1], 'game' => $games[$matches[1]], 'roomCode' => $code]);
    }
}

// Ancien format /salon/<code> (liens déjà partagés) : c'était toujours le labyrinthe
if (preg_match('#^salon/([A-Za-z0-9]{8})$#', $uri, $matches)) {
    $code = strtoupper($matches[1]);
    if (preg_match('/^[A-HJKMNP-Z2-9]{8}$/', $code)) {
        header('Location: /labyrinthe/salon/' . $code, true, 301);
        exit;
    }
}

// 404 : aucune route ne correspond
http_response_code(404);
render_view('404');
