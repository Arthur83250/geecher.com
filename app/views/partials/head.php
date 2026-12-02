<?php
/**
 * En-tête commun. Variables attendues avant l'include :
 *   $title     (string)            titre de la page
 *   $noindex   (bool)              true pour demander aux moteurs de recherche de ne pas indexer
 *   $importmap (array<string,string>) modules importables par leur nom, ex. ['three' => '/assets/js/lib/three/three.module.js']
 *   $navCurrent (string)           lien actif de l'en-tête : 'home' ou 'games'
 *   $bodyClass  (string)           classe du <body> : 'home' = fond spatial en pleine intensité
 *   $mainClass  (string)           classe de la zone centrale : '' (contenu centré) ou 'wide' (pleine largeur)
 */
$title = $title ?? 'geecher.com';
$noindex = $noindex ?? false;
$importmap = $importmap ?? [];
$mainClass = $mainClass ?? '';
$bodyClass = $bodyClass ?? '';
?>
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title><?= e($title) ?></title>
<?php if ($noindex): ?>
  <meta name="robots" content="noindex, nofollow">
<?php endif; ?>
<?php if ($importmap !== []): ?>
  <script type="importmap"><?= json_encode(['imports' => $importmap], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_THROW_ON_ERROR) ?></script>
<?php endif; ?>
  <meta name="author" content="<?= e(AGENCY_NAME) ?>">
  <meta name="theme-color" content="#141317">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <!-- Étape 258 : Cinzel, la police des grands titres (titre du jeu, titres de page, phases de la partie) -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&display=swap">
  <link rel="stylesheet" href="/assets/css/theme.css">
  <link rel="stylesheet" href="/assets/css/style.css">
  <script type="module" src="/assets/js/space-bg.js"></script>
</head>
<body<?= $bodyClass !== '' ? ' class="' . e($bodyClass) . '"' : '' ?>>
<div class="bg-space" aria-hidden="true"><i></i><i></i><i></i></div>
<?php require __DIR__ . '/header.php'; ?>
<div class="site-main<?= $mainClass !== '' ? ' ' . e($mainClass) : '' ?>">
