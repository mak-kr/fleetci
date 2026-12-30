#!/bin/sh
# Lanceur de l'agent Edge FleetCI (role 3).
# Le role 2 copie tout le dossier agent/ sur le noeud, installe
# Node 22, et systemd execute ce script au premier plan.
set -eu
cd "$(dirname "$0")"
exec node src/agent.js
