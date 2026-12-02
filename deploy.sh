#!/bin/sh
# Mise à jour du site sur le serveur : ./deploy.sh
# Récupère la dernière version depuis GitHub ; réinstalle les dépendances du serveur de jeu si elles ont changé ;
# redémarre geecher-game seulement si quelque chose a changé dans server/.
set -e
cd "$(dirname "$0")"

old=$(git rev-parse HEAD)
git pull --ff-only
new=$(git rev-parse HEAD)

if [ "$old" = "$new" ]; then
  echo "Déjà à jour."
  exit 0
fi

git diff --stat "$old" "$new" | tail -n 1
changed=$(git diff --name-only "$old" "$new")

if echo "$changed" | grep -q '^server/package'; then
  echo "Dépendances du serveur de jeu modifiées : npm ci"
  (cd server && npm ci --omit=dev)
fi

if echo "$changed" | grep -q '^server/'; then
  sudo systemctl restart geecher-game
  echo "geecher-game redémarré."
else
  echo "Pas de changement dans server/ : pas de redémarrage (Ctrl+F5 côté navigateur)."
fi
