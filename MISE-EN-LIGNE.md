# Mettre en ligne une mise à jour

Le code part de ton PC, passe par GitHub, puis le VPS le récupère.

```
PC  ──git push──▶  GitHub (Arthur83250/geecher.com, privé)  ──git pull──▶  VPS (/var/www/geecher)
```

## 1. Sur le PC : envoyer les changements

Dans le terminal, depuis le dossier du projet (`Documents/_GEECHER/WEB/geecher`) :

```
git status
git add -A
git commit -m "Ce qui change, en une phrase"
git push
```

- `git status` montre ce qui a changé. C'est facultatif, mais utile pour vérifier avant d'envoyer.
- `git add -A` prépare tous les changements, y compris les fichiers ajoutés ou supprimés.
- `git commit -m "…"` enregistre une version avec un message, par exemple `"Néoptis : œil de la nuit"`.
- `git push` envoie cette version sur GitHub.

**Moteur de partie partagé (étape 650).** Le moteur (`server/src/engine/`) et les règles des Biomes (`server/src/biomes/`) tournent aussi dans le navigateur, pour les parties solo. Leur copie côté navigateur (`www/assets/js/engine/` et `www/assets/js/biomes/`) doit rester identique. Après toute modification côté serveur, avant le commit, lance depuis `server/` :

```
node tools/sync-engine.js
```

Le test `test/mirror.js` échoue si une copie a été oubliée.

## 2. Sur le VPS : récupérer et appliquer

Connecte-toi au VPS en SSH (utilisateur `debian`), puis :

```
cd /var/www/geecher && ./deploy.sh
```

Le script fait tout seul :

1. `git pull` pour récupérer la nouvelle version ;
2. `npm ci` si les dépendances du serveur de jeu (`server/package*.json`) ont changé ;
3. `sudo systemctl restart geecher-game` **seulement si** quelque chose a changé dans `server/`. Il peut alors demander ton mot de passe.

Messages possibles :

| Message | Signification |
|---|---|
| `Déjà à jour.` | Rien de nouveau sur GitHub : as-tu bien fait `git push` ? |
| `geecher-game redémarré.` | Le serveur de jeu a été mis à jour et relancé. |
| `Pas de changement dans server/ : pas de redémarrage` | Seuls le site ou le jeu côté navigateur ont changé. |

## 3. Vérifier

- Dans le navigateur, **Ctrl+F5** sur geecher.com pour recharger sans le cache.
- Si le serveur de jeu a redémarré, lance une partie pour vérifier.
- En cas de souci côté serveur de jeu :
  ```
  sudo systemctl status geecher-game
  sudo journalctl -u geecher-game -n 50
  ```

## En cas de problème

**`git pull` refuse (« Your local changes would be overwritten » ou « Not possible to fast-forward »).**
Un fichier a été modifié directement sur le VPS, par exemple via FileZilla. Ne modifie plus les fichiers à la main sur le serveur : tout passe par le PC. Pour voir ce qui a été modifié :

```
cd /var/www/geecher && git status
```

Pour jeter ces modifications du serveur et reprendre exactement la version de GitHub :

```
git reset --hard origin/main && ./deploy.sh
```

**Revenir à la version précédente** (la mise à jour casse quelque chose). Sur le PC :

```
git revert HEAD
git push
```

Puis `./deploy.sh` sur le VPS. Cela crée une nouvelle version qui annule la dernière, sans rien effacer de l'historique.

**Ce qui n'est pas dans Git** (voir `.gitignore`) : `node_modules/`, les fichiers `.env` et les clés. Ils restent sur le VPS et ne sont jamais écrasés par une mise à jour.

## Informations utiles

- Dépôt : https://github.com/Arthur83250/geecher.com (branche `main`)
- Site sur le VPS : `/var/www/geecher`
- Serveur de jeu : service `geecher-game` (dossier `/var/www/geecher/server`, `node src/server.js`)
- Sauvegarde faite lors du passage à Git : `/home/debian/geecher.sauvegarde`. Tu peux la supprimer une fois que tout fonctionne.
