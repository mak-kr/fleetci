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

## Version piegee (test canary)

Deux variables d'environnement, lues au demarrage, 0 par defaut.
Sans elles, l'app se comporte normalement.

- `ERROR_RATE` : proportion de reponses 500 sur `GET /`, entre 0 et 1
  (ex. 0.3 = environ 30 % d'erreurs).
- `LATENCY_MS` : delai ajoute en millisecondes sur `GET /`,
  plafonne a 10000.

`/health` et `/metrics` ne sont jamais touches : le deploiement
reussit, et le monitoring detecte les erreurs via
`app_errors_total` et la lenteur via
`app_request_duration_seconds`. Il faut du trafic sur `/` pour
que les erreurs soient comptees, Prometheus ne lit que `/metrics`.

Exemple :

    ERROR_RATE=0.3 LATENCY_MS=200 npm start