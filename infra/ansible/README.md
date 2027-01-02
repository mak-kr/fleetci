# FleetCI — rôle 2 : provisionnement Ansible

Ce dossier appartient au rôle 2. Il ne modifie ni `app/`, ni `agent/`, ni
`observability/`, ni le pipeline des autres membres.

## 1. Ce que nous déployons

- Trois nœuds Edge distincts : 1 canary + 2 stable (amd64/arm64).
- Docker Engine et Compose sur Ubuntu 22.04/24.04, via le dépôt officiel.
- Identité unique et groupe de chaque nœud, clé Cosign publique, secrets hors Git.
- Agent du rôle 3 lancé avec systemd sur une VM Linux réelle.
- UFW, authentification SSH par clé uniquement et filtre IPv4 des ports Docker Edge.
- Prometheus/Grafana par Docker Compose avec les fichiers du rôle 4.
- Mesure chronométrée du redéploiement et test d'idempotence.

Le contrôleur est Ansible. Les nœuds restent autonomes : l'agent du rôle 3
consulte `fleet/desired.json` et réconcilie la version toutes les 30 s.
Ansible ne fait pas les rollouts ni les vérifications de signature de chaque image.

## 2. Contrats et décisions à valider en équipe

| Contrat | Valeur |
|---|---|
| Image définitive | `ghcr.io/mak-kr/fleetci:<sha du commit>` |
| État voulu | `fleet/desired.json` : clés canary et stable |
| Groupe | `/etc/fleet/group` (canary/stable) |
| Clé publique | `/etc/fleet/cosign.pub` |
| Secrets | `/etc/fleet/secrets.env` (root:root, 0600) |
| Identité proposée | `/etc/fleet/node-id`, FLEET_NODE_ID, FLEET_NODE_TOKEN |
| Agent proposé | Lanceur agent.sh + modules JavaScript du rôle 3 ; Node.js 22, systemd et FLEET_DESIRED_URL |
| Port app proposé | 3000/TCP (modifier fleet_app_port si besoin) |
| Monitoring | Compose fourni par rôle 4 ; accès UI sur loopback via tunnel SSH ; collecte vers IP des nœuds |

Le token est généré localement (256 bits) une fois, renouvelé sur une machine
neuve et non exporté. Il identifie le nœud mais **ne constitue pas encore une
authentification réseau** : rôle 3 doit le consommer et convenir de sa
validation. La clé publique réelle et les empreintes des binaires Cosign
doivent venir du rôle 1. Aucun secret privé n'est inclus.

Le compte SSH doit exister, être non-root et disposer de sudo. Le compte
`fleet-runtime` est verrouillé et non-root. Le service d'administration de
l'agent tourne en root car Docker rootful implique des privilèges root ;
ne pas ajouter un utilisateur non-root au groupe docker en le présentant
comme non privilégié. Le rôle 3 doit lancer le conteneur applicatif non-root
et en lecture seule. Rootless Docker demanderait une intégration différente.

## 3. Test indépendant maintenant (VM Ubuntu du développeur)

Prérequis déjà installés : Python, Ansible, Docker/Compose, QEMU binfmt ARM64,
OpenSSH, sudo. Le contrôleur ne doit pas travailler directement sur le dossier
partagé VMware (permissions et fins de ligne). Copier d'abord vers Linux.

```bash
source ~/fleetci-venv/bin/activate
cd ~/fleetci-role2-lab/infra/ansible
python tests/test_static.py
bash lab/run.sh
```

Le script construit deux images SSH de test (amd64 et arm64), crée trois
conteneurs non privilégiés, vérifie leurs clés d'hôte depuis Docker, lance
Ansible et vérifie groupe, identité, permissions, unicité des jetons et
idempotence (`changed=0` au second passage). Le troisième nœud est ARM64
émulé par défaut. Les ports SSH ne sont accessibles que depuis la VM.
Il déploie aussi une stack de test Prometheus/Grafana dans la VM et teste
leur disponibilité HTTP. Le mot de passe Grafana est généré hors Git.

Premier passage : téléchargements des images et paquets ; ARM64 peut être lent.
Pour un test rapide si réseau limité :
```bash
FLEET_LAB_ARM64=0 FLEET_LAB_MONITORING=0 bash lab/run.sh
```
Cela **ne valide pas** ARM64 ni le monitoring. Relancer le test complet ensuite.
Pour repartir de zéro ou libérer les conteneurs :
```bash
bash lab/cleanup.sh
```
Le nettoyage ne supprime que les conteneurs lab étiquetés et sa stack Compose ;
les images téléchargées et résultats restent. Un nouveau lab recrée les
nœuds et leurs jetons. Aucun conteneur existant n'est écrasé par run.sh.

- Prometheus : http://127.0.0.1:19090
- Grafana : http://127.0.0.1:13000 (utilisateur admin ; secret local dans
  `~/.local/state/fleetci-role2-lab/monitor.env`, ne pas partager).
- Les fichiers `results/` contiennent les temps et journaux locaux ; ils sont
  ignorés par Git. Ne publier que les chiffres/journaux relus et expurgés.

Le lab ne lance ni Docker imbriqué, ni systemd sur les nœuds conteneurisés.
L'agent factice ne télécharge aucune image, la clé est factice et Prometheus se
surveille lui-même. Pas de validation de Cosign, du firewall réel, d'un
rollout, de la métrique applicative ou de la disponibilité de trois VM
indépendantes. QEMU user-mode ne fournit pas un noyau ARM natif.

## 4. Déploiement véritable — après intégration

Prérequis : Ubuntu 22.04 ou 24.04 propre, systemd, Python3/apt, SSH par clé
fonctionnel, utilisateur non-root sudo, accès réseau aux dépôts, IP connues,
inventaire local et artefacts réels des rôles 1, 3, 4. Un nœud arm64 réel
ou émulé approprié est nécessaire pour tester le binaire ARM64 en situation
réelle. Ne pas exécuter sur une machine partagée ou non autorisée.

```bash
cp inventory/hosts.example.yml inventory/hosts.local.yml
nano inventory/hosts.local.yml
# Remplacer les IP, utilisateur, CIDR, chemins; activer fleet_confirm_real.
ansible-inventory -i inventory/hosts.local.yml --graph
ansible -i inventory/hosts.local.yml all -m ping
ansible-playbook -i inventory/hosts.local.yml site.yml --syntax-check
bash scripts/redeploy.sh inventory/hosts.local.yml -K
```

Vérifier l'empreinte des hôtes via la console de chaque VM avant de les
accepter dans known_hosts. Ne jamais désactiver le contrôle host key.
`-K` demande le mot de passe sudo si nécessaire (pas le jeton).
Pour un compte sudo sans mot de passe, omettre `-K`.

Paramètres à remplir dans l'inventaire local :
- `ansible_host`, `ansible_user`, éventuellement `ansible_port`, clé SSH via
  `--private-key /chemin/prive` (ou ssh-agent).
- `fleet_admin_cidr` : source IPv4 réelle de l'administration SSH, si nécessaire
  par machine ; `fleet_metrics_cidr` : IP du collecteur ; `fleet_app_port`.
- `fleet_cosign_public_key` : chemin absolu de la clé publique du rôle 1.
- `fleet_cosign_version` : tag ex. vX.Y.Z, `fleet_cosign_sha256` : mapping
  amd64/arm64 contenant les SHA-256 officiels vérifiés de cette version.
- `fleet_agent_source` : chemin absolu du dossier `agent/` réel du rôle 3.
  Le lanceur et les modules nécessaires sont copiés avec une liste explicite.
- `fleet_confirm_agent_signature_verification: true` seulement après un test
  de refus d'image non signée par le rôle 3 (voir section 8).
- `fleet_desired_url` : URL HTTPS réelle ; si dépôt privé, convenir de la
  méthode d'accès avec le rôle 3. Aucun PAT dans l'URL.
- `fleet_monitoring_source` : dossier absolu de configurations du rôle 4,
  `fleet_monitoring_files` : liste des fichiers exacts (y compris les
  sous-chemins de provisioning Grafana), `fleet_monitoring_compose`.
- `fleet_monitoring_env_source` : éventuel fichier d'environnement privé sur
  le contrôleur, non versionné. Le Compose doit référencer les variables et
  publier ses ports sur 127.0.0.1. Utiliser un tunnel SSH pour l'UI.
- `fleet_confirm_real: true` uniquement après vérification.

Les fichiers vers les nœuds sont copiés à partir du contrôleur.
Ne pas mettre de PAT, token GHCR, mot de passe ou clé privée dans l'inventaire
ou le dépôt. Si GHCR est privé, prévoir une identité limitée en lecture et un
mécanisme de connexion Docker externe sécurisé ; non fourni par ce rôle tant
que le contrat d'authentification du groupe n'est pas fixé.

### Accès monitoring réel (exemple, ports à confirmer)
```bash
ssh -N -L 9090:127.0.0.1:9090 -L 3000:127.0.0.1:3000 ubuntu@IP_MONITOR
```
Les métriques des nœuds sont accessibles au collecteur sur le port convenu.

## 5. Sécurité et limites à vérifier le jour de la démo

UFW autorise SSH avant son activation et vérifie que le CIDR contient la source
SSH actuelle, puis bloque les connexions entrantes non autorisées. Le rôle
n'efface pas les anciennes règles : utiliser des VM fraîches. La configuration
SSH est validée avant rechargement. Garder un accès console de secours ;
les règles Match ou d'autres configurations SSH peuvent modifier le résultat.

Docker publie via DNAT et peut contourner UFW. La chaîne dédiée
FLEETCI-EDGE dans DOCKER-USER filtre le port IPv4 publié par l'app ; le
service doit être actif avant l'agent. Le monitoring refuse les ports
publiés sans liaison loopback. Ce modèle suppose le backend iptables
de Docker, IPv4 et un seul port applicatif publié. Pas de mode host,
de publication IPv6, d'autres ports conteneurs ou de backend nftables
expérimental sans adapter/tester la politique. Les restrictions de ports
ne remplacent pas TLS ni l'authentification de l'application.
Tester depuis une IP autorisée ET non autorisée ; vérifier
`sudo ufw status verbose`, `sudo iptables -S DOCKER-USER`,
`sudo iptables -S FLEETCI-EDGE`, `sudo systemctl status fleet-agent`.
Aucune de ces validations réseau système n'est effectuée par le lab.

Les paquets Docker sont installés depuis APT sans version figée : le
déploiement est répétable, pas une reconstruction bit à bit. Avant une démo,
consigner les versions/installations effectives. Ansible core 2.17 fonctionne
avec Python 3.10 mais est en fin de vie ; pour une utilisation durable,
passer à une version maintenue et un Python compatible.

## 6. Protocole de mesure

`lab/run.sh` fournit build_seconds, first_seconds, second_seconds et
monitoring_seconds si activé. Le temps de provisioning lab commence quand
SSH et les dépendances de base sont prêts. Un deuxième passage teste
l'idempotence, ce n'est pas une nouvelle installation à froid.
Le temps réel doit être mesuré avec `scripts/redeploy.sh` sur des VM fraîches ;
il inclut l'installation, la configuration, le lancement de l'agent et
la disponibilité Compose (pas le rollout applicatif). Le temps d'attente
de saisie du mot de passe sudo est inclus si -K est utilisé.
Refaire au moins trois fois, relever le contexte (CPU, RAM, architecture,
réseau, cache, nombre de nœuds), noter succès/échec et publier les données
brutes, médiane, min/max ; pour un percentile fiable, augmenter le nombre
d'essais. Ne pas inventer de résultats.

Documentation officielle :
- https://docs.docker.com/engine/install/ubuntu/
- https://docs.docker.com/engine/network/packet-filtering-firewalls/
- https://docs.sigstore.dev/cosign/system_config/installation/
- https://docs.ansible.com/projects/ansible/latest/reference_appendices/release_and_maintenance.html

## 7. Résultats du laboratoire

Les essais du 26 décembre 2026 sont détaillés dans VALIDATION.md.
Le provisionnement des trois conteneurs et le monitoring ont été
validés, ainsi que leur idempotence.

### Particularité QEMU ARM64

Sur Ubuntu 22.04 avec QEMU user-mode 6.2, la configuration
binfmt_misc initiale (flags PF) ne permettait pas à sudo de
fonctionner dans le conteneur ARM64.

Le flag C a été activé temporairement dans la VM de test
(flags POCF), ce qui a permis le provisionnement ARM64.

Ce changement affecte les règles de gestion des privilèges
dans la VM. Il ne doit pas être appliqué automatiquement
sur une machine de production.

Diagnostic :
    cat /proc/sys/fs/binfmt_misc/qemu-aarch64
    sudo docker exec -u fleetadmin fleetci-r2-stable2 sudo -n id

Après nettoyage du laboratoire, restaurer la configuration
gérée par le paquet Ubuntu :
    sudo update-binfmts --disable qemu-aarch64
    sudo update-binfmts --enable qemu-aarch64

Si ARM64 ne fonctionne pas, le mode FLEET_LAB_ARM64=0 permet
de poursuivre les tests AMD64 sans prétendre valider ARM64.

## 8. Intégration avec les rôles 3 et 4 — 2 janvier 2027

### Agent

Le code observé sur `role3/rollback` utilise Node.js 22 et le lanceur
`agent/agent.sh`, avec `package.json` et les trois modules `src/`.
Ansible les copie, vérifie leur syntaxe et configure systemd. La version
Node v22.23.0 est épinglée, avec les SHA-256 x64 et ARM64 officiels
(https://nodejs.org/dist/v22.23.0/SHASUMS256.txt). Actualiser les deux
empreintes si l'équipe change la version. Aucun npm install n'est requis
pour les fichiers examinés (pas de dépendances externes).

Par défaut l'agent reçoit `FLEET_PUBLISH_HOST=ansible_host` et
`FLEET_APP_PORT=3000`. Pour une machine ayant plusieurs interfaces,
renseigner l'IPv4 de collecte avec `fleet_publish_host` par nœud ;
elle doit être présente sur celui-ci. Le CIDR du monitoring doit être
autorisé par le filtre Docker. Exécuter le trafic de test depuis une
source autorisée, ou convenir d'une politique distincte avec le groupe.

L'agent examiné ne lance pas encore de vérification Cosign avant
`docker run`. Installer Cosign et sa clé avec Ansible ne suffit pas.
Le déploiement réel est bloqué par défaut jusqu'à confirmation
explicite du test de signature (y compris rollback). Cette confirmation
manuelle ne remplace pas la vérification cryptographique par l'agent.

### État désiré

Le service systemd reçoit `FLEET_DESIRED_URL` depuis `fleet_desired_url`
dans l'inventaire local. Avant modification des hôtes, le playbook
vérifie depuis chaque nœud la disponibilité HTTPS et les clés JSON
`canary` et `stable` (chaînes). Ne renseigner aucune information
d'authentification dans l'URL.

Candidat à confirmer en équipe :
`https://raw.githubusercontent.com/mak-kr/fleetci/fleet-state/fleet/desired.json`.
Au moment de la préparation, la branche fleet-state n'était pas visible.
Si le dépôt est privé, le raw anonyme ne convient pas ; la méthode
d'accès doit être validée avec le rôle 3. L'agent examiné ne fournit
pas d'en-tête d'authentification. En cas d'usage GitHub, mesurer aussi
le délai de propagation/cache avant de dépendre d'une boucle de 30 s.

Le script `observability/rollout.sh` examiné écrit le fichier local
uniquement. Le propriétaire du rollout doit publier chaque changement
(canary, promotion, rollback) vers la source effectivement interrogée
par les agents. Une branche seule ne synchronise rien. Alternative :
un endpoint HTTPS convenu, lisible par les agents, qui sert le fichier
mis à jour par le rollout sans cache. Pas de modification du script
du rôle 4 dans ce rôle.

### Monitoring

D'après `role4/pannes`, les six fichiers Compose/Prometheus/alertes/Grafana
sont copiés via une liste explicite. `targets/nodes.yml` est généré
automatiquement (IP et port, labels node et group) dans
`/opt/fleet-monitoring/targets/` à côté de prometheus.yml.
La découverte est rafraîchie par Prometheus (10 s dans la configuration
examinée). Le fichier source targets/nodes.yml n'est pas copié.
Les adresses documentaires de l'exemple ne sont pas celles de la démo.

### Validation ciblée (sans reconstruire les conteneurs SSH)

Depuis une copie Linux sur la VM, avec Ansible activé :

```bash
bash scripts/test-integration.sh
# Facultatif : chemin absolu du dossier observability/ du rôle 4,
# extrait de role4/pannes dans un emplacement séparé.
bash scripts/test-integration.sh /chemin/vers/observability
# Après vérification, arrêter uniquement cette stack de test :
bash scripts/cleanup-integration.sh
```

Le test vérifie les trois entrées YAML et l'idempotence du rendu.
La stack optionnelle vérifie que Prometheus découvre les 3 cibles
avec leurs labels et que Grafana répond. Les IP de documentation
ne sont pas joignables : ce test ne valide ni des métriques collectées,
ni un rollout, ni le lancement réel de l'agent, ni les firewalls.
Les ports locaux utilisés sont 9090 et 3000 ; les libérer au préalable
si une autre stack les utilise. Aucun changement de QEMU nécessaire.
