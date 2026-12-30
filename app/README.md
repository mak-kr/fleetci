# fleet-app (role 3)

Application Node sans dependance externe, exposee par chaque noeud de la flotte.

- `GET /health` : 200 avec le statut et la version, pour le health check de l'agent.
- `GET /metrics` : metriques Prometheus du contrat (requetes, erreurs, durees, label version) et fausse temperature de capteur.
- `GET /` : nom, version et fausse lecture de capteur.
- Version lue depuis `APP_VERSION`, port depuis `PORT` (3000 par defaut).

Lancer : `npm start` - Tester : `npm test`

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
