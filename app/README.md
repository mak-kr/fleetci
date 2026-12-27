# fleet-app (role 3)

Application Node sans dependance externe, exposee par chaque noeud de la flotte.

- `GET /health` : 200 avec le statut et la version, pour le health check de l'agent.
- `GET /metrics` : metriques Prometheus du contrat (requetes, erreurs, durees, label version) et fausse temperature de capteur.
- `GET /` : nom, version et fausse lecture de capteur.
- Version lue depuis `APP_VERSION`, port depuis `PORT` (3000 par defaut).

Lancer : `npm start` - Tester : `npm test`
