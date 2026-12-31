#!/bin/bash
# Deploy this folder to ~/public_html/games.
# Usage: ./sync.sh [--dry-run]
set -euo pipefail

SRC="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/"
DEST="$HOME/public_html/games/"

if [[ "$SRC" == "$DEST" ]]; then
    echo "error: source and destination are the same ($SRC)" >&2
    exit 1
fi

DRY_RUN=()
for arg in "$@"; do
    case "$arg" in
        --dry-run|-n) DRY_RUN+=(--dry-run) ;;
        -h|--help)
            echo "Usage: $0 [--dry-run]"
            echo "Syncs $(dirname -- "$SRC") to $DEST"
            exit 0
            ;;
        *)
            echo "error: unknown argument: $arg" >&2
            echo "Usage: $0 [--dry-run]" >&2
            exit 2
            ;;
    esac
done

if [[ ${#DRY_RUN[@]} -eq 0 ]]; then
    mkdir -p "$DEST"
fi

rsync -av --delete \
    --exclude='.git/' \
    --exclude='.DS_Store' \
    --exclude='sync.sh' \
    "${DRY_RUN[@]}" \
    "$SRC" "$DEST"
