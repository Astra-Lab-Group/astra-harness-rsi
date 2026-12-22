#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
pkg=$PWD
base_repo=$(node -p "require('./scripts/dsh-base.json').repository")
pin=$(node -p "require('./scripts/dsh-base.json').commit")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/dsh" "$work/consumer"
test "pnpm@$(pnpm --version)" = "$(node -p 'require("./package.json").packageManager')"
pnpm install --ignore-scripts --frozen-lockfile
pnpm test --maxWorkers=3
repo=${DSH_GIT_DIR:-}
if [[ -z $repo ]]; then
    repo=$work/source.git
    git init --bare -q "$repo"
    git -C "$repo" fetch --depth=1 "$base_repo" "$pin"
fi
git -C "$repo" archive "$pin" | tar xf - -C "$work/dsh"
cd "$work/dsh"
node "$pkg/scripts/stage.mjs"
git apply --whitespace=error "$pkg/scripts/dsh-lock.patch"
pnpm install --frozen-lockfile --ignore-scripts
pnpm exec tsx scripts/generate-typert.ts
pnpm exec tsc -b packages/typert/generator packages/astra/rsi packages/astra/rsi/tsconfig.client.json
cd packages/astra/rsi
for face in host client; do
    ../../../node_modules/.bin/tsdown --config-loader native --env.DSH_BUILD_FACE "$face"
done
cd "$pkg"
rm -rf -- lib
cp -R "$work/dsh/packages/astra/rsi/lib" lib
pnpm pack --pack-destination "$work/consumer"
cd "$work/consumer"
set -- ./*.tgz
test "$#" = 1
python3 "$pkg/scripts/inspect.py" "$1"
printf '%s\n' '{"name":"rsi-consumer","version":"0.0.0","private":true,"type":"module"}' > package.json
pnpm add --ignore-scripts "$1"
node --input-type=module -e '
  for (const suffix of ["", "/client", "/plugin", "/typert", "/remote", "/boundary"]) {
    if (suffix === "/client") {
      globalThis.window = { __ModuleLoader__: { load: ({ id }) => { globalThis.__rsiClientId = id } } }
    }
    const m = await import("@astra-lab-group/astra-dsh-rsi" + suffix)
    if (suffix === "/client" && globalThis.__rsiClientId !== "@astra-lab-group/astra-dsh-rsi") throw Error("Client bundle did not register")
    if (suffix === "/plugin" && typeof m.apply !== "function") throw Error("Missing plugin entry point")
    console.log("Loaded", suffix || "root")
  }'
mkdir -p "$pkg/../dist/npm"
cp "$1" "$pkg/../dist/npm/"
sha256sum "$1"
