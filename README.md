# FleetCI — CI/CD pour une flotte Edge

Projet du cours Cloud (ESIR). Rendu : 12 janvier 2027.

## Rôles
| Rôle | Dossiers | Qui |
|---|---|---|
| 1. CI et chaîne de build | `.github/workflows/`, `app/Dockerfile` | Kerim Mohamed |
| 2. Déploiement Ansible | `infra/ansible/` | |
| 3. App et agent Edge | `app/`, `agent/` | |
| 4. Monitoring, canary, pannes | `observability/`, `scenarios/`, `fleet/` | |

## Règles
- Pas de push direct sur `main` : une branche `role<N>/<sujet>` + une Pull Request.
- Une PR = CI verte + relue par une autre personne.
- Aucun secret dans le dépôt.

## Contrats
- Images : `ghcr.io/<pseudo>/fleetci:<sha du commit>`
- `fleet/desired.json` : `{ "canary": "<image>", "stable": "<image>" }`
- App : `GET /health` (200 si ok), `GET /metrics` (format Prometheus)