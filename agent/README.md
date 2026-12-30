# fleet-agent (role 3)

Agent Edge de reconciliation, sans dependance externe.

Toutes les 30 secondes, il lit la version voulue, le groupe du noeud
(`/etc/fleet/group` : canary ou stable) et la version en cours, puis
decide : deployer, ne rien faire si deja a jour, ou refuser si les
informations sont invalides. Logs JSON horodates, arret propre.

## Deploiement

Le deploiement est reel : l'agent telecharge l'image si elle manque
sur le noeud, remplace le conteneur `fleet-app` avec les options
durcies (lecture seule, tmpfs /tmp, aucun pouvoir special,
no-new-privileges, redemarrage automatique), puis attend que
`/health` reponde avant de mettre a jour l'etat local. Si la sante
ne repond pas, le conteneur casse est supprime et l'agent
redeploie tout seul l'ancienne version : c'est le rollback local,
signale par `rolledBack: true` dans les logs. La version cassee est
notee dans l'etat local et n'est pas reessayee en boucle tant que
la version voulue ne change pas (`failed_version_held`). La
verification Cosign reste a venir.

## Version voulue

- `FLEET_DESIRED_URL` : URL HTTPS du `desired.json` (fournie par le
  service systemd du role 2). L'agent en garde une copie locale
  (`FLEET_DESIRED_CACHE_PATH`, par defaut
  `/var/lib/fleet/desired-cache.json`) relue hors ligne, avec
  `desiredSource: "cache"` dans les logs.
- Sans URL, lecture du fichier local `FLEET_DESIRED_PATH`
  (par defaut `fleet/desired.json` du depot), utile en test.

## Configuration

- `FLEET_GROUP_PATH` : groupe du noeud, `/etc/fleet/group`.
- `FLEET_CURRENT_PATH` : etat local,
  `/var/lib/fleet/current.json`.
- `FLEET_PUBLISH_HOST` : adresse de publication du port de l'app,
  `127.0.0.1` par defaut. Sur un vrai noeud, mettre l'IP du noeud
  pour que Prometheus puisse lire `/metrics`.
- `FLEET_APP_PORT` : port publie, 3000 par defaut.
- `FLEET_CONTAINER_NAME` : nom du conteneur, `fleet-app`.
- `FLEET_INTERVAL_MS` : intervalle de reconciliation, 30000.

## Lancement sur un noeud

Le role 2 installe Node 22, copie tout le dossier `agent/` et lance
`agent/agent.sh` au premier plan via systemd, comme prevu par son
service. Mode un seul passage, pour tester :
`node src/agent.js --once`.

Lancer : `npm start` - Tester : `npm test`
