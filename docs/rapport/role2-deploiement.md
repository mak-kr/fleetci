# Rôle 2 — Architecture et déploiement reproductible (brouillon)

## Architecture
Le contrôleur Ansible configure une flotte de trois nœuds (un canary,
deux stable) et une machine de monitoring. L'inventaire décrit l'adresse
et le groupe de chaque nœud. Les playbooks déclarent les paquets, comptes,
fichiers et services à obtenir. Les nœuds récupèrent ensuite leur état
voulu depuis le dépôt via l'agent : Ansible n'est pas le moteur du rollout.

## Sécurité des nœuds
Un groupe et une identité sont déposés dans /etc/fleet. Chaque machine
génère son jeton avec un générateur cryptographique lors du premier
provisionnement. Le fichier de secrets est lisible uniquement par root
(mode 0600). Le compte d'administration SSH est non-root et l'accès par
clé est validé avant désactivation des mots de passe. UFW limite les
accès hôte, tandis qu'un filtre IPv4 de DOCKER-USER protège le port
applicatif publié. Prometheus/Grafana publient sur loopback ; accès par
tunnel SSH. La clé publique Cosign provient du rôle 1 et est utilisée par
l'agent du rôle 3 avant déploiement. L'agent rootful reste privilégié ;
le conteneur applicatif doit être non-root et en lecture seule (rôle 3).

| Menace | Mesure proposée | Risque résiduel |
|---|---|---|
| Compromission SSH | Clé, compte non-root, CIDR et UFW | Clé volée, compte sudo compromis |
| Fuite de jeton | Mode 0600, hors Git et journaux | Un root compromis lit les secrets |
| Exposition involontaire | UFW et filtre Docker dédié, UI loopback | Autres ports, IPv6 ou autre backend à tester |
| Image non signée | Clé Cosign distribuée par Ansible | Vérification effective à réaliser par l'agent |
| Altération de l'identité | Nom de nœud et jeton propre | Authentification du jeton à intégrer |
| Panne lors d'une installation | Rejeu du playbook et tests d'idempotence | Réseau indisponible, dépendances externes |

## Protocole
Mesurer le provisionnement initial sur trois machines fraîchement préparées
(SSH seulement), puis un deuxième passage sans modifier l'état.
Noter nombre de nœuds, architecture, RAM/CPU, cache, réseau, versions.
Mesurer séparément le build du lab et le déploiement réel. Le laboratoire
utilise trois conteneurs dont un ARM64 via QEMU user-mode ; ses résultats
ne doivent pas être présentés comme une mesure de trois VM en production.

## Résultats expérimentaux du 26 décembre 2026

Les tests ont été réalisés sur une VM Ubuntu 22.04 disposant
de 4 vCPU et 8 Go de RAM, avec deux conteneurs AMD64 et un
conteneur ARM64 émulé par QEMU.

| Opération | Temps (s) | Résultat |
|---|---:|---|
| Construction initiale des images | 221 | OK |
| Construction avec cache | 2 | OK |
| Provisionnement initial | 45.419 | 3/3 nœuds |
| Deuxième provisionnement | 44.250 | Aucune modification |
| Deuxième exécution du monitoring | 18.132 | Aucune modification |

Les trois nœuds disposent de jetons distincts, conservés lors
du second passage. Les contrôles d'identité, de groupe et
de permissions sont réussis.

Prometheus et Grafana sont opérationnels. Leurs ports sont
publiés uniquement sur l'interface locale du contrôleur.

Le deuxième passage Ansible ne modifie aucun des trois nœuds
ni la stack de monitoring, ce qui valide leur idempotence
dans les conditions du laboratoire.

### Limites expérimentales

Le laboratoire ne reproduit pas une installation complète
sur des VM vierges. L'agent et la clé Cosign sont factices.
Les mécanismes systemd, UFW, DOCKER-USER et la vérification
des signatures restent à tester lors de l'intégration.

Les mesures devront être répétées sur des machines fraîches
pour calculer des statistiques représentatives du redéploiement.