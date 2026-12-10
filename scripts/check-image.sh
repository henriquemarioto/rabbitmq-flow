#!/usr/bin/env bash
# Confere o conteúdo de uma imagem Docker antes de distribuí-la:
# - sem sharp, @img/* nem libvips (LGPL);
# - com /app/LICENSE e /app/THIRD_PARTY_NOTICES não vazios.
# Só lista os arquivos (docker create + export): nada da imagem é executado e nenhum broker é necessário.
#
#   npm run image:check -- <imagem>
set -euo pipefail

image="${1:?usage: check-image.sh <image>}"

container="$(docker create "$image")"
listing="$(mktemp)"
# -v remove também o volume anônimo criado para /app/data.
trap 'docker rm -v "$container" > /dev/null; rm -f "$listing"' EXIT
docker export "$container" | tar -tvf - > "$listing"

status=0

forbidden="$(grep -E '/node_modules/(sharp|@img)/|libvips' "$listing" || true)"
if [ -n "$forbidden" ]; then
  echo "Image check failed: $image contains sharp/@img/libvips files ($(wc -l <<< "$forbidden")):" >&2
  # sed em vez de head: head fecharia o pipe e, com pipefail, abortaria o script.
  sed -n '1,10p' <<< "$forbidden" >&2
  status=1
fi

for file in LICENSE THIRD_PARTY_NOTICES; do
  # Colunas do tar: permissões, dono, tamanho, data, hora, caminho.
  if ! awk -v path="app/$file" '$1 ~ /^-/ && $6 == path && $3 > 0 { found = 1 } END { exit !found }' "$listing"; then
    echo "Image check failed: /app/$file is missing or empty in $image" >&2
    status=1
  fi
done

[ "$status" -eq 0 ] && echo "Image OK: $image has the license notices and no sharp/@img/libvips files."
exit "$status"
