-- Base catalogue: four ready-made baskets + three add-ons. Idempotent and never overwrites
-- edits the owner makes afterwards (ON CONFLICT DO NOTHING / WHERE NOT EXISTS).
-- Baskets start with an empty recipe (contents + photos are filled in from the admin panel).

INSERT INTO "Product" ("id","slug","nameFr","nameEn","descFr","descEn","priceCents","featured","active","archived","sortOrder","isDemo","updatedAt")
VALUES
  (gen_random_uuid()::text,'classic-christmas-basket','Panier de Noël classique','Classic Christmas Basket','','',7999,true,true,false,100,false,CURRENT_TIMESTAMP),
  (gen_random_uuid()::text,'golden-celebration-basket','Panier Célébration dorée','Golden Celebration Basket','','',9999,true,true,false,101,false,CURRENT_TIMESTAMP),
  (gen_random_uuid()::text,'prestige-collection-basket','Panier Collection Prestige','Prestige Collection Basket','','',12499,true,true,false,102,false,CURRENT_TIMESTAMP),
  (gen_random_uuid()::text,'royal-christmas-basket','Panier de Noël royal','Royal Christmas Basket','','',15499,true,true,false,103,false,CURRENT_TIMESTAMP)
ON CONFLICT ("slug") DO NOTHING;

-- put them in the Christmas collection when it exists
INSERT INTO "ProductCollection" ("productId","collectionId")
SELECT p."id", c."id" FROM "Product" p, "Collection" c
WHERE c."slug" = 'noel' AND p."slug" IN ('classic-christmas-basket','golden-celebration-basket','prestige-collection-basket','royal-christmas-basket')
ON CONFLICT DO NOTHING;

-- add-ons (placeholder prices, editable in Admin > Catalog > Add-ons)
INSERT INTO "Component" ("id","kind","nameFr","nameEn","descFr","descEn","priceCents","stockOnHand","lowStockThreshold","capacityCost","capacity","sortOrder","isDemo","updatedAt")
SELECT gen_random_uuid()::text,'ADDON'::"ComponentKind",v.fr,v.en,'','',v.price,50,5,0,0,v.sort,false,CURRENT_TIMESTAMP
FROM (VALUES
  ('Cadres photo','Picture frames',1999,200),
  ('Bougies','Candles',1499,201),
  ('Verres noirs en verre','Black glass cups',2499,202)
) AS v(fr,en,price,sort)
WHERE NOT EXISTS (SELECT 1 FROM "Component" c WHERE c."kind" = 'ADDON' AND c."nameEn" = v.en);
