#!/usr/bin/env bash
set -euo pipefail
bash scripts/check-privacy.sh
python3 scripts/check-pairing.py
bash impl-dsh/scripts/check.sh
