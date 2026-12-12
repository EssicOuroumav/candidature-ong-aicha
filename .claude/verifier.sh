#!/usr/bin/env bash
# Vérification complète du projet : tests node (contrôle des secrets, page, script Google, navigateur).
# Moins de 5 minutes, aucun service réel.
set -euo pipefail
cd "$(dirname "$0")/.."
node --test --test-timeout=120000 "tests/*.test.mjs"
echo "VERIFICATION OK"
