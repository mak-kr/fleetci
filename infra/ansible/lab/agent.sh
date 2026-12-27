#!/bin/sh
# Fixture sans Docker ni connexion au registre : jamais utilisée par site.yml.
set -eu
test -s /etc/fleet/group
test -s /etc/fleet/cosign.pub
test -s /etc/fleet/secrets.env
echo "Agent de test : configuration présente"
