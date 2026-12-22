#!/usr/bin/env bash
set -euo pipefail
tag=${GITHUB_REF_NAME#v}
version=$(node -p 'require("./impl-dsh/package.json").version')
test "$tag" = "$version" || {
    echo "tag $tag does not match impl-dsh/package.json $version" >&2
    exit 1
}
test "$(git rev-parse HEAD)" = "$GITHUB_SHA" || {
    echo "checkout does not match the tag commit" >&2
    exit 1
}
git fetch --no-tags origin main
git merge-base --is-ancestor "$GITHUB_SHA" FETCH_HEAD || {
    echo "tag commit is not on origin/main" >&2
    exit 1
}
git switch --force-create main "$GITHUB_SHA"
printf 'release version verified: %s\n' "$version"
