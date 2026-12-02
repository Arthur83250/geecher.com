<?php
/**
 * Fin de page commune : ferme la zone centrale, ajoute le pied de page et les scripts. Variable optionnelle avant l'include :
 *   $scripts (string[])  scripts à charger (modules ES), par ex. ['/assets/js/salon.js']
 */
?>
</div>
<?php require __DIR__ . '/footer.php'; ?>
<?php foreach (($scripts ?? []) as $src): ?>
  <script type="module" src="<?= e($src) ?>"></script>
<?php endforeach; ?>
</body>
</html>
