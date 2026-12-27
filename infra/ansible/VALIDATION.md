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
