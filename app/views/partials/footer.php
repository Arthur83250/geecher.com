<footer class="site-footer">
  <p>&copy; <?= e(date('Y')) ?> geecher.com · Site et jeux créés par <a href="<?= e(AGENCY_URL) ?>" target="_blank" rel="noopener"><?= e(AGENCY_NAME) ?></a> · <a href="/mentions-legales">Mentions légales</a></p>
</footer>
<?= json_ld([
    '@context' => 'https://schema.org',
    '@type' => 'WebSite',
    'name' => 'geecher.com',
    'url' => 'https://' . ($_SERVER['HTTP_HOST'] ?? 'geecher.com') . '/',
    'inLanguage' => 'fr',
    'creator' => ['@type' => 'Organization', 'name' => AGENCY_NAME, 'url' => AGENCY_URL],
]) ?>
