#!/usr/bin/env bash
# SPDX-License-Identifier: EUPL-1.2
# Copyright (c) 2026 Chura IT Consultancy (Kustgloed)

set -euo pipefail

usage() {
    echo "Usage: $0 EMPTY_OUTPUT_DIRECTORY [REVISION] [--signed ACTIVE_KEY_ID SPARE_KEY_ID]" >&2
    exit 2
}
# Without --signed this is the unsigned build check, which refuses an image with update keys.
positional=()
signed=()
while [[ $# -gt 0 ]]; do
    case "$1" in
        --signed) [[ $# -eq 3 ]] || usage; signed=("$@"); shift 3 ;;
        -*) usage ;;
        *) positional+=("$1"); shift ;;
    esac
done
[[ ${#positional[@]} -ge 1 && ${#positional[@]} -le 2 ]] || usage
set -- "${positional[@]}"

tools_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$tools_dir/../.." && pwd)"
revision="$(git -C "$repo" rev-parse --verify --end-of-options "${2:-HEAD}^{commit}")"
# The archive has no history: pass the version commit and the clock floor (commit time) automatically.
commit="$(git -C "$repo" rev-parse --short=7 "$revision")"
epoch="$(git -C "$repo" log -1 --format=%ct "$revision")"
mkdir -p -- "$1"
out="$(cd "$1" && pwd)"
if [[ -n "$(ls -A -- "$out")" ]]; then
    echo "The output directory must be empty." >&2
    exit 2
fi

scratch="$(mktemp -d)"
trap 'rm -f -- "$scratch/source.tar" "$scratch/image-id"; rmdir -- "$scratch"' EXIT
git -C "$repo" archive --format=tar --output="$scratch/source.tar" "$revision"
chmod a+r "$scratch/source.tar"

docker build --platform linux/arm64 --iidfile "$scratch/image-id" "$tools_dir"
docker run --rm --platform linux/arm64 --user "$(id -u):$(id -g)" \
    --env "KITE_FW_COMMIT=$commit" --env "SOURCE_DATE_EPOCH=$epoch" \
    --mount "type=bind,source=$scratch/source.tar,target=/input/source.tar,readonly" \
    --mount "type=bind,source=$out,target=/out" \
    "$(cat "$scratch/image-id")" "$revision" ${signed[@]+"${signed[@]}"}
