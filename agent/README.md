# fleet-agent (role 3)

Agent Edge de reconciliation, sans dependance externe.

Toutes les 30 secondes, il lit la version voulue (`fleet/desired.json`),
le groupe du noeud (`/etc/fleet/group` : canary ou stable) et la version
en cours, puis decide : deployer, ne rien faire si deja a jour, ou refuser
si les informations sont invalides. Logs JSON horodates, arret propre.

Chemins configurables : `FLEET_DESIRED_PATH`, `FLEET_GROUP_PATH`,
`FLEET_CURRENT_PATH`, intervalle `FLEET_INTERVAL_MS` (30000 par defaut).
Mode un seul passage : `node src/agent.js --once`.

Etat actuel : decision et boucle prouvees en simulation, application
simulee par mise a jour atomique de l'etat. Deploiement Docker reel,
health check, rollback et verification Cosign a venir.

Lancer : `npm start` - Tester : `npm test`
