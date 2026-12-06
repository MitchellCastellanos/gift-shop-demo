-- Initial content for the four base baskets (preliminary information from the client; all of it is
-- editable from the admin panel afterwards).
-- Safe to re-run and safe on top of owner edits: every statement only touches rows that are still in
-- their initial state (empty description / no recipe / no images / not yet linked).

-- 1) Included contents as reusable inventory components (ITEM). Created only if missing, never updated.
INSERT INTO "Component" ("id","kind","nameFr","nameEn","descFr","descEn","priceCents","stockOnHand","lowStockThreshold","capacityCost","capacity","customEligible","sortOrder","isDemo","updatedAt")
SELECT gen_random_uuid()::text,'ITEM'::"ComponentKind",v.fr,v.en,'','',0,20,3,1,0,false,v.sort,false,CURRENT_TIMESTAMP
FROM (VALUES
  ('Craquelins avec fromage','Crackers with cheese',300),
  ('Gaufrettes','Wafers',301),
  ('Chocolat Snickers','Snickers chocolate',302),
  ('Tasse de Noël','Christmas-themed mug',303),
  ('Cadre photo peint de 4 × 6 pouces','Painted 4 × 6-inch picture frame',304),
  ('Bougie','Candle',305)
) AS v(fr,en,sort)
WHERE NOT EXISTS (SELECT 1 FROM "Component" c WHERE c."kind" = 'ITEM' AND c."isDemo" = false AND c."nameEn" = v.en);

-- 2) Names, descriptions and display order (only while the product still has no description).
UPDATE "Product" p SET "nameFr"=v.nfr, "nameEn"=v.nen, "descFr"=v.dfr, "descEn"=v.den, "sortOrder"=v.sort, "updatedAt"=CURRENT_TIMESTAMP
FROM (VALUES
  ('classic-christmas-basket','Panier classique de Noël','Classic Christmas Basket',
   'Un cadeau de Noël intemporel, présenté avec soin : craquelins avec fromage, gaufrettes et chocolat Snickers. Une attention simple et élégante pour partager la magie des Fêtes.',
   'A timeless Christmas gift, thoughtfully presented: crackers with cheese, wafers and Snickers chocolate. A simple, elegant gesture to share the magic of the season.', 100),
  ('golden-celebration-basket','Panier Célébration dorée','Golden Celebration Basket',
   'Craquelins avec fromage, gaufrettes et chocolat Snickers, accompagnés d’une tasse de Noël : une sélection festive pour célébrer les Fêtes avec élégance.',
   'Crackers with cheese, wafers and Snickers chocolate, joined by a Christmas-themed mug: a festive selection to celebrate the holidays in style.', 101),
  ('prestige-collection-basket','Collection Prestige','Prestige Collection',
   'Une présentation d’exception, avec un cadre photo peint de 4 × 6 pouces à la place du panier traditionnel. La collection réunit craquelins avec fromage, gaufrettes, chocolat Snickers et tasse de Noël.',
   'An exceptional presentation, with a painted 4 × 6-inch picture frame in place of the traditional basket. The collection brings together crackers with cheese, wafers, Snickers chocolate and a Christmas-themed mug.', 102),
  ('royal-christmas-basket','Panier Royal de Noël','Royal Christmas Basket',
   'Notre sélection la plus complète : craquelins avec fromage, gaufrettes, chocolat Snickers, tasse de Noël, cadre photo peint de 4 × 6 pouces et bougie. Un cadeau de prestige pour les grandes occasions.',
   'Our most complete selection: crackers with cheese, wafers, Snickers chocolate, a Christmas-themed mug, a painted 4 × 6-inch picture frame and a candle. A prestigious gift for the grandest occasions.', 103)
) AS v(slug,nfr,nen,dfr,den,sort)
WHERE p."slug" = v.slug AND p."descFr" = '' AND p."descEn" = '';

-- 3) Contents (recipe), only for baskets that have none yet.
INSERT INTO "ProductComponent" ("productId","componentId","quantity")
SELECT p."id", c."id", 1
FROM (VALUES
  ('classic-christmas-basket','Crackers with cheese'),('classic-christmas-basket','Wafers'),('classic-christmas-basket','Snickers chocolate'),
  ('golden-celebration-basket','Crackers with cheese'),('golden-celebration-basket','Wafers'),('golden-celebration-basket','Snickers chocolate'),('golden-celebration-basket','Christmas-themed mug'),
  ('prestige-collection-basket','Crackers with cheese'),('prestige-collection-basket','Wafers'),('prestige-collection-basket','Snickers chocolate'),('prestige-collection-basket','Christmas-themed mug'),('prestige-collection-basket','Painted 4 × 6-inch picture frame'),
  ('royal-christmas-basket','Crackers with cheese'),('royal-christmas-basket','Wafers'),('royal-christmas-basket','Snickers chocolate'),('royal-christmas-basket','Christmas-themed mug'),('royal-christmas-basket','Painted 4 × 6-inch picture frame'),('royal-christmas-basket','Candle')
) AS v(slug,item)
JOIN "Product" p ON p."slug" = v.slug
JOIN LATERAL (SELECT "id" FROM "Component" WHERE "kind"='ITEM' AND "isDemo"=false AND "nameEn"=v.item ORDER BY "createdAt" LIMIT 1) c ON true
WHERE NOT EXISTS (SELECT 1 FROM "ProductComponent" pc WHERE pc."productId" = p."id")
ON CONFLICT DO NOTHING;

-- 4) Provisional photos (existing generated images; the client replaces them from the admin).
INSERT INTO "ProductImage" ("id","productId","url","altFr","altEn","sortOrder")
SELECT gen_random_uuid()::text, p."id", v.url, p."nameFr", p."nameEn", 0
FROM (VALUES
  ('classic-christmas-basket','/images/products/panier-petit-cadeau.jpg'),
  ('golden-celebration-basket','/images/products/panier-cafe-the.jpg'),
  ('prestige-collection-basket','/images/products/panier-douceurs-noel.jpg'),
  ('royal-christmas-basket','/images/products/panier-prestige.jpg')
) AS v(slug,url)
JOIN "Product" p ON p."slug" = v.slug
WHERE NOT EXISTS (SELECT 1 FROM "ProductImage" i WHERE i."productId" = p."id");

-- 5) Christmas / Noël collection, when it exists (the demo seed links them too).
INSERT INTO "ProductCollection" ("productId","collectionId")
SELECT p."id", c."id" FROM "Product" p, "Collection" c
WHERE c."slug" = 'noel' AND p."slug" IN ('classic-christmas-basket','golden-celebration-basket','prestige-collection-basket','royal-christmas-basket')
ON CONFLICT DO NOTHING;

-- 6) The six previous demo baskets are deactivated (kept in the database, never deleted).
UPDATE "Product" SET "active" = false, "featured" = false, "updatedAt" = CURRENT_TIMESTAMP
WHERE "isDemo" = true AND "slug" IN ('reveillon','douceurs','cafe-the','chaleureux','petit-cadeau','prestige') AND "active" = true;
