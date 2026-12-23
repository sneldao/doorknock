#!/bin/sh
# Sprite-local morning digest scheduler — runs scripts/morning-brief.mjs
# once per day at DIGEST_HOUR_UTC (default 13 = 05:00 PT / 08:00 ET).
#
# Why a sprite-local loop and not a public wake endpoint: it exposes zero
# network surface. There is nothing to authenticate because there is
# nothing to reach — the cost-exposure question for unattended operation
# is answered by not creating the endpoint at all. Spend is bounded three
# ways regardless: BRIEF_WATCHLIST_ONLY means an empty watchlist is a
# no-op, lastRunAt dedup caps each subject at one brief per ~20h, and the
# global Convex breakers hard-cap total daily spend.
#
# Managed as a sprite-env service (auto-restart, visible in services list):
#   sprite-env services create --name digest-cron --cmd /bin/sh \
#     --args -lc --args "cd /app && exec scripts/digest-cron.sh" ...
# Logs: /app/briefs/cron.log (append-only; trim occasionally by hand).

set -u
HOUR=${DIGEST_HOUR_UTC:-13}
mkdir -p /app/briefs

echo "$(date -u +%FT%TZ) digest-cron up — daily run at $(printf %02d "$HOUR"):00 UTC" >> /app/briefs/cron.log

while true; do
  secs_today=$(( $(date -u +%-H) * 3600 + $(date -u +%-M) * 60 + $(date -u +%-S) ))  # unpadded: 08/09 are invalid octal in POSIX arithmetic
  target=$(( HOUR * 3600 ))
  delta=$(( target - secs_today ))
  [ "$delta" -le 0 ] && delta=$(( delta + 86400 ))
  echo "$(date -u +%FT%TZ) next run in $(( delta / 3600 ))h$(( (delta % 3600) / 60 ))m" >> /app/briefs/cron.log
  sleep "$delta"

  echo "$(date -u +%FT%TZ) digest run starting" >> /app/briefs/cron.log
  (
    cd /app || exit 1
    BRIEF_WATCHLIST_ONLY=1 BRIEF_OUT_DIR=/app/briefs \
      node scripts/morning-brief.mjs
  ) >> /app/briefs/cron.log 2>&1
  echo "$(date -u +%FT%TZ) digest run finished (exit $?)" >> /app/briefs/cron.log
done
