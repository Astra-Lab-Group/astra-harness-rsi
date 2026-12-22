#!/usr/bin/env bash
set -euo pipefail
version=$(node -p 'require("./impl-dsh/package.json").version')
case "$version" in
    *-*) tag=next ;;
    *) tag=latest ;;
esac
printf 'publishing %s with dist-tag %s\n' "$version" "$tag"
pnpm --dir impl-dsh publish --access public --tag "$tag"
