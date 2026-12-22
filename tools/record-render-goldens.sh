#!/bin/sh
# Records src/lib/visuals/__fixtures__/render-goldens-current.json from the renderers as they were at BASE (the
# commit the gallery theme started from), never from the working tree, so render-parity.test.ts proves today's
# renderers still draw for Swiss, transit and blueprint exactly what they drew then. Rerunning it with the default
# BASE reproduces the file; moving BASE forward is a deliberate act that belongs in its own commit.
set -eu
BASE=${1:-dcab9a9}
DIR=src/lib/visuals/__goldens_base__
rm -rf "$DIR"
mkdir -p "$DIR"
trap 'rm -rf "$DIR"' EXIT
for f in $(git ls-tree --name-only "$BASE" src/lib/visuals/ | grep -E '\.(ts|js|json)$' | grep -v '\.test\.ts$'); do
  git show "$BASE:$f" > "$DIR/$(basename "$f")"
done
# one level deeper than the original folder
perl -pi -e "s#'\.\./\.\./#'../../../#g" "$DIR"/*.ts
cp tools/render-goldens-recorder.ts "$DIR/record.test.ts"
GOLDENS_BASE="$BASE" GOLDENS_OUT=src/lib/visuals/__fixtures__/render-goldens-current.json npx vitest run "$DIR/record.test.ts"
