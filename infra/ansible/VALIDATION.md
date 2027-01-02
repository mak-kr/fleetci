# Validation du rôle 2 — 26 décembre 2026

## Environnement de test

- Ubuntu 22.04 sous VMware.
- 4 vCPU, 8 Go de RAM.
- Ansible core 2.17.14.
- Docker Engine 29.10.2, Compose 5.8.1.
- Deux conteneurs AMD64 et un conteneur ARM64 émulé avec QEMU.

## Résultats

| Test | Résultat |
|---|---|
| Tests statiques Python/PyYAML | 5/5 |
| Validation syntaxique des playbooks | 4/4 |
| Connexions SSH | 3/3 |
| Provisionnement initial | 3/3 |
| Groupe, identité et permissions | OK |
| Unicité et conservation des jetons | OK |
| Idempotence des nœuds | changed=0 |
| Déploiement Prometheus/Grafana | OK |
| Idempotence du monitoring | changed=0 |
| Disponibilité HTTP des services | 2/2 |

## Mesures préliminaires

| Opération | Durée (s) |
|---|---:|
| Construction initiale des images | 221 |
| Construction avec cache | 2 |
| Provisionnement initial des trois nœuds | 45.419 |
| Deuxième provisionnement | 44.250 |
| Deuxième exécution du monitoring | 18.132 |

La mesure du monitoring inclut la saisie du mot de passe sudo.
Ces mesures sont individuelles et ne constituent pas une série statistique.

## Difficultés rencontrées

- DNS Docker : résolu par redémarrage du service Docker.
- Sudo sous ARM64 : activation temporaire du flag C de binfmt_misc
  dans la VM de test.
- Monitoring : correction de la transmission du JSON Compose
  avec les filtres Ansible from_json et to_json.

## Limites

Le laboratoire utilise un agent factice, une clé publique de test
et des configurations provisoires de monitoring.

Le déploiement réel sur VM vierges, Cosign, systemd, UFW,
DOCKER-USER et l'intégration des autres rôles restent à valider.

## Mise à jour intégration — 2 janvier 2027

Contrôles structurels réalisés lors de la préparation du patch :
- 7 tests statiques Python/PyYAML réussis.
- Liste des fichiers d'exécution de role3/rollback et des fichiers de
  configuration de role4/pannes : fichiers présents dans les archives examinées.
- Montage du répertoire targets et chemin de découverte Prometheus cohérents.
- Syntaxe des trois modules JavaScript examinés : valide avec node --check
  (version du contrôleur de préparation, pas un test de Node 22 sur les cibles).

### Validation dynamique sous Ubuntu

Tests réalisés le 2 janvier 2027 avec la configuration réelle
du monitoring issue de role4/pannes (commit 5bc543b).

| Test | Résultat |
|---|---|
| Tests statiques | 7/7 |
| Syntaxe des playbooks | 4/4 |
| Génération des trois cibles Prometheus | OK |
| Exactitude des IP, ports, noms et groupes | OK |
| Idempotence du template | OK |
| Premier déploiement du monitoring | ok=20, changed=7, failed=0 |
| Deuxième déploiement du monitoring | ok=20, changed=0, failed=0 |
| Découverte des trois cibles | OK |
| Prometheus 3.5.0 | Ready |
| Grafana 12.1.1 | HTTP 200, database OK |
| Accessibilité publique de desired.json | HTTP 200 |

### Mesures

| Opération | Durée (s) |
|---|---:|
| Suite complète des tests ciblés | 71.951 |
| Rejeu du playbook monitoring | 27.773 |

Ces durées incluent la saisie du mot de passe sudo.
Les deux mesures ne couvrent pas le même périmètre.

### Difficulté rencontrée

Le test statique attendait initialement une URL vide.
Il a été actualisé après la configuration de fleet-state.
Les sept tests passent après cette correction.

### Limites et points restant à valider

- Installation réelle de Node.js 22 et exécution de l'agent.
- Vérification Cosign et refus des images non signées.
- Déploiement sur les véritables machines Edge.
- Collecte effective des métriques applicatives.
- Publication de desired.json lors des rollouts et rollbacks.
- Fraîcheur du JSON distant malgré le cache GitHub.

Les IP utilisées pour les tests de découverte sont fictives.
La découverte des cibles ne garantit donc pas leur état UP.

Les résultats du 26 décembre concernent la version initiale
et ses fixtures.
