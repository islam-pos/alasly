#!/bin/bash
set -eo pipefail

repository_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
home_directory="${HOME:?cPanel HOME is not set}"
application_root="$home_directory/autocare-erp"
data_directory="${DATA_DIR:-$home_directory/autocare-erp-data}"
node_environment="$home_directory/nodevenv/autocare-erp/server/22/bin/activate"
client_dist="${CLIENT_DIST_DIR:-$repository_root/client/dist}"

if [[ ! -f "$node_environment" ]]; then
  echo "The cPanel Node.js 22 environment could not be found: $node_environment" >&2
  exit 1
fi

if [[ ! -d "$application_root/server" || ! -d "$application_root/client" ]]; then
  echo "The cPanel application directories were not found under $application_root" >&2
  exit 1
fi

reuse_runtime_dependencies=0
if [[ -d "$application_root/server/node_modules" \
  && -f "$application_root/server/node_modules/.package-lock.json" \
  && -f "$application_root/server/package.json" \
  && -f "$application_root/server/package-lock.json" ]] \
  && cmp -s "$repository_root/server/package.json" "$application_root/server/package.json" \
  && cmp -s "$repository_root/server/package-lock.json" "$application_root/server/package-lock.json"; then
  reuse_runtime_dependencies=1
fi

. "$node_environment"

install_dependencies() {
  local project_root="$1"
  local installed_lock="$project_root/node_modules/.package-lock.json"

  if [[ -f "$installed_lock" \
    && ! "$project_root/package.json" -nt "$installed_lock" \
    && ! "$project_root/package-lock.json" -nt "$installed_lock" ]]; then
    echo "Reusing installed dependencies for $project_root"
    return
  fi

  echo "Installing build dependencies for $project_root"
  npm ci --prefix "$project_root" --include=dev --no-audit --no-fund
}

install_dependencies "$repository_root/server"

if [[ ! -f "$repository_root/server/generated/prisma/index.js" \
  || ! -f "$repository_root/server/generated/prisma/libquery_engine-debian-openssl-1.0.x.so.node" ]]; then
  echo "The committed Prisma client or its cPanel Linux engine is missing; regenerate and commit it before deploying." >&2
  exit 1
fi

seed_destination_tmp=""
cleanup_seed_database() {
  if [[ -n "$seed_destination_tmp" ]]; then
    rm -f -- "$seed_destination_tmp"
  fi
}
trap cleanup_seed_database EXIT

seed_database=""
for candidate in \
  "$repository_root/server/prisma/autocare.db" \
  "$application_root/server/prisma/autocare.db"; do
  if [[ -s "$candidate" ]]; then
    seed_database="$candidate"
    break
  fi
done
if [[ -z "$seed_database" && ! -s "$data_directory/autocare.db" ]]; then
  echo "No starter or live cPanel database was found; refusing to deploy without one." >&2
  exit 1
fi
if [[ -n "$seed_database" ]]; then
  echo "Using starter database from $seed_database"
else
  echo "Keeping the existing live database; no starter database is needed"
fi

echo "Building server with the committed Prisma client"
npm --prefix "$repository_root/server" run build
if [[ ! -f "$client_dist/index.html" ]]; then
  echo "The prebuilt client is missing or invalid: $client_dist/index.html" >&2
  exit 1
fi
echo "Using the prebuilt client from $client_dist"

mkdir -p \
  "$application_root/server/src" \
  "$application_root/server/dist" \
  "$application_root/server/generated/prisma" \
  "$application_root/server/prisma" \
  "$application_root/client/dist"

cp -a "$repository_root/server/src/." "$application_root/server/src/"
cp -a "$repository_root/server/dist/." "$application_root/server/dist/"
cp -a "$repository_root/server/generated/prisma/." "$application_root/server/generated/prisma/"
cp -a "$client_dist/." "$application_root/client/dist/"
cp -f "$repository_root/server/cpanel-start.cjs" "$application_root/server/cpanel-start.cjs"
cp -f "$repository_root/server/cpanel-start.mjs" "$application_root/server/cpanel-start.mjs"
cp -f "$repository_root/server/package.json" "$application_root/server/package.json"
cp -f "$repository_root/server/package-lock.json" "$application_root/server/package-lock.json"
cp -f "$repository_root/server/tsconfig.json" "$application_root/server/tsconfig.json"
cp -f "$repository_root/server/prisma/schema.prisma" "$application_root/server/prisma/schema.prisma"
if [[ "$reuse_runtime_dependencies" -eq 1 ]]; then
  echo "Reusing production dependencies; package manifests are unchanged"
else
  echo "Installing production runtime dependencies"
  npm install --omit=dev --no-audit --no-fund --prefix "$application_root/server"
fi
if [[ -n "$seed_database" && "$seed_database" != "$application_root/server/prisma/autocare.db" ]]; then
  seed_destination_tmp="$application_root/server/prisma/autocare.db.tmp.$$"
  cp "$seed_database" "$seed_destination_tmp"
  chmod 600 "$seed_destination_tmp"
  mv -f "$seed_destination_tmp" "$application_root/server/prisma/autocare.db"
  seed_destination_tmp=""
fi

mkdir -p "$application_root/server/tmp"
touch "$application_root/server/tmp/restart.txt"
echo "Built application files deployed from $repository_root to $application_root"
