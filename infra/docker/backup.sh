#!/bin/sh
# Phase 0 stub: nightly pg_dump. Wire off-site sync after D15 hosting choice.
set -eu

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
OUT_DIR="${BACKUP_DIR:-/backups}"
mkdir -p "$OUT_DIR"

echo "[backup] dumping database to $OUT_DIR/gharmanager-$STAMP.sql.gz"
pg_dump | gzip > "$OUT_DIR/gharmanager-$STAMP.sql.gz"

if [ -d /data/uploads ]; then
  echo "[backup] archiving uploads"
  tar -czf "$OUT_DIR/uploads-$STAMP.tar.gz" -C /data uploads 2>/dev/null || true
fi

echo "[backup] done $STAMP"
# Keep last 14 dumps locally
ls -1t "$OUT_DIR"/gharmanager-*.sql.gz 2>/dev/null | tail -n +15 | xargs -r rm -f
