# fleet-app (role 3)

Application Node sans dependance externe, exposee par chaque noeud de la flotte.

- `GET /health` : 200 avec le statut et la version, pour le health check de l'agent.
- `GET /metrics` : metriques Prometheus du contrat (requetes, erreurs, durees, label version) et fausse temperature de capteur.
- `GET /` : nom, version et fausse lecture de capteur.
- Version lue depuis `APP_VERSION`, port depuis `PORT` (3000 par defaut).

Lancer : `npm start` - Tester : `npm test`

## Docker

Construire l'image (depuis la racine du depot) :

    docker build -t fleet-app:0.1.0 --build-arg APP_VERSION=0.1.0 app

Lancer comme sur un noeud, non-root et lecture seule :

    docker run -d --name fleet-app \
      --read-only --tmpfs /tmp \
      --cap-drop ALL --security-opt no-new-privileges \
      -p 127.0.0.1:3000:3000 \
      fleet-app:0.1.0

Image legere (base node:22-alpine, aucune dependance externe),
utilisateur node, healthcheck Docker sur /health.
La version est gravee dans l'image au build par --build-arg APP_VERSION
(la CI passe le sha du commit, defaut dev en local).
