#!/usr/bin/env bash
set -euo pipefail

release_dir=${1:?Release directory required}
release_name=${2:?Commit required}
case "$release_name" in ''|*[!0-9a-f]*) echo 'Invalid commit identifier' >&2; exit 1;; esac
if [[ "$release_dir" != "/opt/training-platform/coursework/releases/$release_name" ]]; then
  echo 'Unexpected coursework release directory' >&2
  exit 1
fi
base_dir=/opt/training-platform/coursework
shared_dir="$base_dir/shared"
env_file="$shared_dir/.env.production"
export APP_RELEASE="$release_name"
install -m 700 -d "$shared_dir"

# Не меняем проект training-platform и его тома. Курсовая имеет отдельные образы и БД.
if [[ -z "$(docker ps -aq --filter label=com.docker.compose.project=training-coursework)" ]] \
  && ss -ltn | grep -qE '(^|[[:space:]])[^[:space:]]*:8081[[:space:]]'; then
  echo 'Port 8081 is occupied by a different service' >&2
  exit 1
fi
docker build --tag "training-coursework-api:$release_name" "$release_dir"
docker build --build-arg "VITE_APP_RELEASE=$release_name" \
  --tag "training-coursework-web:$release_name" "$release_dir/client"

docker run --rm -i --user "$(id -u):$(id -g)" \
  --mount "type=bind,src=$shared_dir,dst=/run/coursework" \
  "training-coursework-api:$release_name" node - < "$release_dir/deploy/scripts/bootstrap-coursework.cjs"

compose() {
  docker compose --project-name training-coursework --project-directory "$release_dir" \
    --env-file "$env_file" -f "$release_dir/compose.coursework.yml" "$@"
}
compose config --quiet
previous_release=$(readlink -f "$base_dir/current" 2>/dev/null || true)
compose up --detach --wait --wait-timeout 120 postgres
compose run --rm seed

if compose up --detach --wait --wait-timeout 180 api web \
  && curl --fail --silent --max-time 10 http://127.0.0.1:8081/frontend-health >/dev/null \
  && curl --fail --silent --max-time 10 http://127.0.0.1:8081/api/health | grep -Fq "\"release\":\"$release_name\""; then
  ln -sfn "$release_dir" "$base_dir/current"
  echo "Coursework release $release_name is healthy on port 8081."
  exit 0
fi

echo 'Coursework release did not become healthy.' >&2
compose ps
if [[ "$previous_release" == "$base_dir/releases/"* && -f "$previous_release/compose.coursework.yml" ]]; then
  previous_name=$(basename "$previous_release")
  APP_RELEASE="$previous_name" docker compose --project-name training-coursework \
    --project-directory "$previous_release" --env-file "$env_file" \
    -f "$previous_release/compose.coursework.yml" up --detach --wait --wait-timeout 120 api web
  echo 'Previous coursework release restored; database volume preserved.' >&2
fi
exit 1
