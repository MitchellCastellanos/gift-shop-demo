#!/usr/bin/env bash
# Recreates the isolated e2e database, seeds it and (re)starts a dev server on :3100.
set -e
PGBASE=${PGBASE:-postgresql://postgres@localhost:5432} # e.g. postgresql://postgres:pw@localhost:5432
export ADMIN_PASSWORD=${ADMIN_PASSWORD:-e2e-owner-pass-123}
export DATABASE_URL=$PGBASE/giftdemo_e2e DIRECT_URL=$PGBASE/giftdemo_e2e
pkill -f "next dev -p 3100" 2>/dev/null || true
sleep 1
psql "$PGBASE/postgres" -qc "DROP DATABASE IF EXISTS giftdemo_e2e WITH (FORCE)" -c "CREATE DATABASE giftdemo_e2e"
npx prisma migrate deploy >/dev/null
npx prisma db seed >/dev/null
nohup npx next dev -p 3100 > /tmp/dev3100.log 2>&1 &
for i in $(seq 1 40); do curl -s -o /dev/null localhost:3100/fr && break; sleep 1; done
curl -s -o /dev/null -w "e2e server ready: %{http_code}\n" localhost:3100/fr
# Warm up the main routes so first-hit compilation under `next dev` doesn't slow or flake the browser steps
for p in /fr /en /fr/baskets /en/baskets /fr/baskets/royal-christmas-basket /en/baskets/royal-christmas-basket /fr/cart /en/cart /fr/checkout /en/checkout /fr/track /fr/my-orders /fr/delivery /fr/collections/noel /sitemap.xml /robots.txt /admin/login /admin/orders /admin/catalog/baskets /admin/catalog/addons /admin/catalog/inventory /admin/settings/delivery /api/quote; do
  curl -s -o /dev/null --max-time 120 "localhost:3100$p" || true
done
echo "warm-up done"
