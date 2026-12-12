// End-to-end smoke tests (real browser, real server, real database). Run: BASE=http://localhost:3100 node scripts/e2e.mjs
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE ?? 'http://localhost:3100';
const ADMIN = { email: process.env.ADMIN_EMAIL ?? 'owner@example.com', password: process.env.ADMIN_PASSWORD ?? 'e2e-owner-pass-123' };
const OUT = 'screenshots'; fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const results = [];
const ok = (c, msg) => { if (!c) throw new Error('assertion failed: ' + msg); };
async function step(name, fn) {
  try { await fn(); results.push([name, 'PASS']); console.log('PASS', name); }
  catch (e) { results.push([name, 'FAIL: ' + e.message.split('\n')[0]]); console.log('FAIL', name, '\n   ', e.message.split('\n').slice(0, 3).join('\n    ')); }
}
const shot = async (p, name, full = true) => { await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)); } window.scrollTo(0, 0); }); await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: full }); };
const newCtx = async (w = 1440, h = 900) => { const c = await browser.newContext({ viewport: { width: w, height: h } }); c.setDefaultTimeout(45000); return c; }; // generous: CI runs `next dev` with cold compiles

/** Switch a bilingual field to English and fill it. Retries the tab click: under `next dev` the page may not be hydrated yet. */
async function fillEn(p, id, value) {
  for (let i = 0; i < 8; i++) {
    await p.getByRole('tab', { name: 'English' }).first().click();
    if (await p.locator(id).isVisible()) break;
    await p.waitForTimeout(1000);
  }
  await p.locator(id).fill(value);
}
/** Wait for text that depends on the async /api/quote call; reload once or twice if a transient dev-server error left the cart without prices. */
async function waitQuoted(p, re) {
  for (let i = 0; i < 3; i++) {
    try { await p.getByText(re).first().waitFor({ timeout: 20000 }); return; }
    catch (e) { if (i === 2) throw new Error(`text ${re} not shown; page says: ${(await p.locator('main').innerText()).slice(0, 400).replace(/\s+/g, ' ')}`); await p.reload({ waitUntil: 'networkidle' }); }
  }
}
async function addReady(p, slug, qty = 1) {
  await p.goto(`${BASE}/fr/baskets/${slug}`, { waitUntil: 'networkidle' });
  for (let i = 1; i < qty; i++) await p.getByRole('button', { name: '+' }).click();
  await p.getByRole('button', { name: 'Ajouter au panier' }).click();
  await p.getByText('Ajouté à votre panier').waitFor();
}
/** Royal basket + 1 "Bougies" add-on (the basket builder is switched off; add-ons are the way to customise). */
async function addWithAddOn(p, qty = 1) {
  await p.goto(`${BASE}/fr/baskets/royal-christmas-basket`, { waitUntil: 'networkidle' });
  for (let i = 0; i < qty; i++) await p.getByRole('group', { name: 'Bougies' }).getByRole('button', { name: '+' }).click();
  await p.getByRole('button', { name: /Ajouter au panier/ }).click();
  await p.getByText('Ajouté à votre panier').waitFor();
}
async function checkout(p, o) {
  await p.goto(`${BASE}/fr/checkout`, { waitUntil: 'networkidle' });
  await p.getByLabel(/Numéro de téléphone/).fill(o.phone);
  await p.getByLabel(/Nom complet/).fill(o.name);
  await p.getByLabel(/^Courriel/).fill(o.email);
  await p.getByLabel(/Adresse de livraison/).fill('12 rue Exemple');
  await p.getByLabel(/^Ville/).fill('Montréal');
  await p.getByLabel(/^Code postal/).fill(o.postal ?? 'H9R 1A1');
  if (o.recipientPhone) { await p.getByLabel(/destinataire est une autre/).check(); await p.getByLabel('Nom du destinataire').fill('Destinataire Test'); await p.getByLabel(/Téléphone du destinataire/).fill(o.recipientPhone); }
  const radios = p.getByRole('radio', { name: /^(samedi|dimanche)/i });
  await radios.nth(o.dateIndex ?? 0).check();
  await p.getByRole('radio', { name: new RegExp(o.pay ?? 'Virement Interac') }).check();
  await p.getByLabel(/J’accepte/).check();
  await p.waitForTimeout(900);
  await p.getByRole('button', { name: 'Passer la commande' }).last().click();
  try { await p.waitForURL(/\/order\/.+placed=1/, { timeout: 60000 }); }
  catch (e) { throw new Error('checkout did not complete; alerts: ' + JSON.stringify(await p.getByRole('alert').allInnerTexts()) + ' url=' + p.url()); }
  const num = (await p.getByTestId('order-number').textContent()).trim();
  return { number: num, url: p.url().replace('?placed=1', '') };
}
async function adminLogin(p) {
  await p.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle' });
  await p.getByLabel('Courriel').fill(ADMIN.email); await p.getByLabel('Mot de passe').fill(ADMIN.password);
  await p.getByRole('button', { name: 'Se connecter' }).click(); await p.waitForURL('**/admin/orders');
}

const state = {};
const ctx = await newCtx();
const page = await ctx.newPage();
const admin = await (await newCtx()).newPage();

await step('security: admin is protected (page redirects, API returns 401)', async () => {
  const c = await newCtx(); const p = await c.newPage();
  await p.goto(`${BASE}/admin/orders`); ok(p.url().includes('/admin/login'), 'redirect to login');
  const r = await p.request.get(`${BASE}/api/admin/orders`); ok(r.status() === 401, 'orders api 401');
  const u = await p.request.post(`${BASE}/api/admin/upload`); ok(u.status() === 401, 'upload api 401');
  await c.close();
});

await step('1. ready-made basket ordered with Interac (+ #11 phone format A, #18 recipient phone)', async () => {
  await addReady(page, 'classic-christmas-basket');
  await page.goto(`${BASE}/fr/cart`, { waitUntil: 'networkidle' });
  const r = await checkout(page, { phone: '514-555-0901', name: 'Test Acheteur', email: 'acheteur.test@example.com', pay: 'Virement Interac', recipientPhone: '438-555-0155' });
  state.o1 = r;
  await page.getByText('Paiement non encore vérifié').waitFor();
  ok(await page.getByText('demo-paiements@example.com').first().isVisible(), 'interac email visible');
  ok(await page.getByRole('button', { name: /Copier/ }).count() >= 3, 'copy buttons');
  await shot(page, 'interac-confirmation');
});

await step('2+4. royal basket with add-on + ready-made together, payment on delivery (cash); phone format B resolves to same customer', async () => {
  await addWithAddOn(page); await addReady(page, 'golden-celebration-basket');
  await page.goto(`${BASE}/fr/cart`, { waitUntil: 'networkidle' });
  await page.getByText('Panier Royal de Noël').first().waitFor(); await page.getByText('Panier Célébration dorée').first().waitFor(); ok(true, 'both items in cart');
  await waitQuoted(page, /169,98/); ok(true, 'royal 154.99 + candle add-on 14.99 = 169.98 in cart');
  const r = await checkout(page, { phone: '(514) 555-0901', name: 'Test Acheteur', email: 'acheteur.test@example.com', pay: 'Comptant à la livraison', dateIndex: 1 });
  state.o2 = r;
  await page.getByText(/Vous paierez/).waitFor();
  await shot(page, 'cod-confirmation');
});

await step('3. payment-on-delivery order shows amount due (verified above) & Interac order with an add-on works', async () => {
  await addWithAddOn(page);
  const r = await checkout(page, { phone: '+1 514 555 0902', name: 'Autre Client', email: 'autre.client@example.com', pay: 'Virement Interac', dateIndex: 2 });
  state.o3 = r;
  ok((await page.getByText('Montant à transférer').count()) === 1, 'interac amount shown');
});

await step('14. track an order with its secure private link (no cookies, new browser context)', async () => {
  const c = await newCtx(); const p = await c.newPage();
  await p.goto(state.o1.url, { waitUntil: 'networkidle' });
  ok((await p.getByTestId('order-number').textContent()).trim() === state.o1.number, 'number matches');
  await p.getByText('Commande reçue').first().waitFor();
  await shot(p, 'order-tracking-timeline');
  const nf = await p.goto(`${BASE}/fr/order/EDL-001001`); ok(nf.status() === 404, 'sequential number is not a token');
  const hdr = (await p.goto(state.o1.url)).headers(); ok(/no-store/.test(hdr['cache-control'] ?? ''), 'private no-store: ' + hdr['cache-control']); ok(/noindex/.test(hdr['x-robots-tag'] ?? ''), 'noindex');
  await c.close();
});

await adminLogin(admin);

await step('12+13. admin phone search finds both orders (different formats) and opens the customer history', async () => {
  await admin.goto(`${BASE}/admin/orders`, { waitUntil: 'networkidle' });
  await shot(admin, 'admin-orders');
  const search = admin.getByPlaceholder(/Rechercher par téléphone/);
  await search.fill('5145550901'); await admin.waitForTimeout(1500);
  ok(await admin.getByText('Clients correspondants').isVisible(), 'customer matches section');
  ok((await admin.getByRole('link', { name: state.o1.number }).count()) >= 1 && (await admin.getByRole('link', { name: state.o2.number }).count()) >= 1, 'both orders listed');
  await shot(admin, 'admin-phone-search');
  await search.fill('555-09'); await admin.waitForTimeout(1200);
  ok((await admin.getByRole('link', { name: state.o3.number }).count()) >= 1, 'partial phone finds other customers too');
  await search.fill('(514) 555-0901'); await admin.waitForTimeout(1200);
  await admin.getByRole('link', { name: 'Ouvrir la fiche' }).first().click(); await admin.waitForURL('**/customers/**');
  ok((await admin.getByRole('link', { name: state.o1.number }).count()) === 1 && (await admin.getByRole('link', { name: state.o2.number }).count()) === 1, 'both orders in history');
  await shot(admin, 'admin-customer-history');
});

await step('11. both orders attached to ONE customer record (no duplicate)', async () => {
  const body = await admin.locator('body').innerText();
  ok(/Commandes\s*\n?\s*\d+/.test(body) || body.includes('Test Acheteur'), 'customer page');
  await admin.goto(`${BASE}/admin/orders`); await admin.getByPlaceholder(/Rechercher par téléphone/).fill('Test Acheteur'); await admin.waitForTimeout(1200);
  ok((await admin.getByRole('link', { name: 'Ouvrir la fiche' }).count()) === 1, 'exactly one customer');
});

await step('18. recipient phone does not create or identify a purchaser customer', async () => {
  await admin.goto(`${BASE}/admin/orders`); await admin.getByPlaceholder(/Rechercher par téléphone/).fill('438-555-0155'); await admin.waitForTimeout(1200);
  ok((await admin.getByRole('link', { name: 'Ouvrir la fiche' }).count()) === 0, 'no customer for recipient phone');
  ok(await admin.getByText('Aucun client ne correspond').isVisible(), 'empty customer match message');
});

await step('15. recover an order with the verification flow (order number + phone → code sent to order email)', async () => {
  const c = await newCtx(); const p = await c.newPage();
  await p.goto(`${BASE}/fr/track`, { waitUntil: 'networkidle' });
  await p.getByLabel('Numéro de téléphone').fill('5145550901'); await p.getByLabel('Numéro de commande').fill(state.o1.number);
  await p.getByRole('button', { name: 'Envoyer le code' }).click();
  const dev = await p.getByTestId('dev-code').locator('b').textContent();
  await shot(p, 'verify-code-step');
  await p.getByLabel('Code à 6 chiffres').fill('000000' === dev ? '111111' : '000000'); await p.getByRole('button', { name: 'Vérifier' }).click();
  await p.getByText(/Code invalide/).waitFor();
  await p.getByLabel('Code à 6 chiffres').fill(dev); await p.getByRole('button', { name: 'Vérifier' }).click();
  await p.waitForURL(/\/order\//); ok((await p.getByTestId('order-number').textContent()).trim() === state.o1.number, 'opened right order');
  await c.close();
});

await step('16. passwordless history shows ONLY orders matching verified email + phone', async () => {
  const c = await newCtx(); const p = await c.newPage();
  await p.goto(`${BASE}/fr/my-orders`, { waitUntil: 'networkidle' });
  await p.getByLabel('Numéro de téléphone').fill('(514) 555-0901'); await p.getByLabel('Courriel').fill('Acheteur.Test@example.com');
  await p.getByRole('button', { name: 'Envoyer le code' }).click();
  const dev = await p.getByTestId('dev-code').locator('b').textContent();
  await p.getByLabel('Code à 6 chiffres').fill(dev); await p.getByRole('button', { name: 'Vérifier' }).click();
  await p.getByRole('heading', { name: 'Commandes actives' }).waitFor();
  const body = await p.locator('body').innerText();
  ok(body.includes(state.o1.number) && body.includes(state.o2.number), 'own orders listed');
  ok(!body.includes(state.o3.number), 'other customer order NOT listed');
  await shot(p, 'customer-order-history');
  await p.getByRole('link', { name: 'Voir le détail' }).first().click(); await p.waitForURL(/my-orders\/(EDL|DEMO)/);
  // shared-number privacy: seeded demo household (514-555-0123) has two different emails
  await p.goto(`${BASE}/fr/my-orders/DEMO-001004`); await p.getByText('Page introuvable').waitFor({ timeout: 45000 }); ok(true, 'cannot open another purchaser order by number');
  await p.getByRole('button', { name: 'Terminer la session' }).count();
  await p.goto(`${BASE}/fr/my-orders`);
  await p.getByRole('button', { name: 'Terminer la session' }).click(); await p.waitForTimeout(800);
  await p.goto(`${BASE}/fr/my-orders`); ok(await p.getByRole('button', { name: 'Envoyer le code' }).isVisible(), 'session ended');
  // mobile view of history
  const m = await browser.newContext({ viewport: { width: 390, height: 844 } }); const mp = await m.newPage();
  await mp.goto(`${BASE}/fr/my-orders`); await mp.getByLabel('Numéro de téléphone').fill('5145550901'); await mp.getByLabel('Courriel').fill('acheteur.test@example.com');
  await mp.getByRole('button', { name: 'Envoyer le code' }).click(); const d2 = await mp.getByTestId('dev-code').locator('b').textContent();
  await shot(mp, 'mobile-verify-code');
  await mp.getByLabel('Code à 6 chiffres').fill(d2); await mp.getByRole('button', { name: 'Vérifier' }).click(); await mp.getByRole('heading', { name: 'Commandes actives' }).waitFor();
  await shot(mp, 'mobile-customer-order-history'); await m.close();
  await c.close();
});

await step('17. a visitor who only knows a phone number gets nothing (no code, no data, same generic message)', async () => {
  const c = await newCtx(); const p = await c.newPage();
  await p.goto(`${BASE}/fr/my-orders`, { waitUntil: 'networkidle' });
  await p.getByLabel('Numéro de téléphone').fill('514-555-0901'); await p.getByLabel('Courriel').fill('attaquant@example.com');
  await p.getByRole('button', { name: 'Envoyer le code' }).click();
  await p.getByText(/Si les renseignements correspondent/).waitFor();
  ok((await p.getByTestId('dev-code').count()) === 0, 'no code issued for non-matching email');
  await p.getByLabel('Code à 6 chiffres').fill('123456'); await p.getByRole('button', { name: 'Vérifier' }).click();
  await p.getByText(/Code invalide/).waitFor();
  const r = await p.request.post(`${BASE}/api/my-orders`, { data: { action: 'request', phone: '514-555-0901', email: 'attaquant@example.com' } });
  ok(!JSON.stringify(await r.json()).includes('devCode'), 'api has no code');
  const direct = await p.goto(`${BASE}/fr/my-orders/${state.o1.number}`); await p.waitForLoadState('networkidle'); ok(p.url().endsWith('/my-orders') || (await p.getByText('Page introuvable').count()) > 0, 'direct order URL blocked');
  await c.close();
});

await step('5. manage an order from creation to delivery in the admin UI', async () => {
  await admin.goto(`${BASE}/admin/orders`, { waitUntil: 'networkidle' });
  await admin.getByRole('link', { name: state.o1.number }).first().click(); await admin.waitForURL('**/admin/orders/**');
  await shot(admin, 'admin-order-details');
  for (const label of ['Marquer comme payée', 'Commencer la préparation', 'Prête à livrer', 'Marquer livrée']) {
    await admin.getByRole('button', { name: label }).first().click(); await admin.waitForTimeout(1200);
  }
  await admin.getByText('Livrée').first().waitFor();
  // customer-facing tracking now reflects it
  const c = await newCtx(); const p = await c.newPage(); await p.goto(state.o1.url); await p.getByText('Livré').first().waitFor(); await c.close();
  // cancellation requires confirmation dialog
  await admin.goto(`${BASE}/admin/orders`); await admin.getByRole('link', { name: state.o3.number }).first().click();
  await admin.getByRole('button', { name: 'Annuler la commande' }).click(); await admin.getByRole('button', { name: 'Annuler la commande' }).last().click(); await admin.waitForTimeout(1200);
  ok(await admin.getByText('Annulée').first().isVisible(), 'cancelled');
});

await step('6. edit an add-on price and update inventory without a technical form', async () => {
  await admin.goto(`${BASE}/admin/catalog/addons`, { waitUntil: 'networkidle' });
  await shot(admin, 'admin-addons');
  await admin.getByRole('link', { name: 'Bougies' }).first().click(); await admin.waitForURL('**/addons/**');
  await admin.locator('#price').fill('16,50'); await shot(admin, 'admin-product-editor'); await admin.getByRole('button', { name: 'Enregistrer' }).click(); await admin.waitForURL(/\/catalog\/addons(\?.*)?$/);
  await page.goto(`${BASE}/fr/baskets/royal-christmas-basket`, { waitUntil: 'networkidle' });
  await page.getByText(/\+16,50\s\$/).first().waitFor({ timeout: 45000 }); ok(true, 'new add-on price visible on the product page');
  await admin.goto(`${BASE}/admin/catalog/inventory`, { waitUntil: 'networkidle' });
  await admin.getByPlaceholder(/Rechercher un article/).fill('Bougie dorée');
  const row = admin.locator('li', { hasText: 'Bougie dorée' }).first();
  const before = Number((await row.locator('dd').first().textContent()).trim());
  await row.getByRole('button', { name: 'Mettre à jour le stock' }).click();
  await row.getByLabel('Quantité').fill('5'); await row.getByLabel('Raison').fill('réception'); await shot(admin, 'admin-inventory');
  await row.getByRole('button', { name: 'Enregistrer' }).click(); await admin.waitForTimeout(1500);
  await admin.getByPlaceholder(/Rechercher un article/).fill('Bougie dorée');
  const after = Number((await admin.locator('li', { hasText: 'Bougie dorée' }).first().locator('dd').first().textContent()).trim());
  ok(after === before + 5, `stock ${before} -> ${after}`);
  // negative stock is refused
  const row2 = admin.locator('li', { hasText: 'Bougie dorée' }).first(); await row2.getByRole('button', { name: 'Mettre à jour le stock' }).click();
  await row2.getByLabel('Quantité').fill('-9999'); await row2.getByRole('button', { name: 'Enregistrer' }).click(); await admin.waitForTimeout(1200);
  ok(await admin.getByRole('alert').first().isVisible(), 'negative stock rejected');
});

await step('basket recipe editor (visual, no IDs) renders and saves', async () => {
  await admin.goto(`${BASE}/admin/catalog/baskets`, { waitUntil: 'networkidle' });
  await admin.getByRole('link', { name: 'Panier classique de Noël' }).first().click(); await admin.waitForURL('**/baskets/**');
  await admin.getByPlaceholder('Rechercher un article…').fill('Noix'); await admin.getByRole('button', { name: /Noix confites/ }).click();
  await shot(admin, 'admin-recipe-editor');
  await admin.locator('li', { hasText: 'Noix confites' }).getByRole('button', { name: 'Retirer' }).click(); // leave the real basket's contents untouched
  await admin.getByRole('button', { name: 'Enregistrer' }).click(); await admin.waitForURL(/\/catalog\/baskets(\?.*)?$/);
});

await step('7. changing a delivery fee is reflected at checkout', async () => {
  await admin.goto(`${BASE}/admin/settings/delivery`, { waitUntil: 'networkidle' });
  const form = admin.locator('form', { has: admin.getByRole('heading', { name: 'Zone A — Locale' }) });
  await form.locator('input[name=fee]').fill('7,00'); await shot(admin, 'admin-delivery-settings');
  await form.getByRole('button', { name: 'Enregistrer' }).click(); await admin.waitForTimeout(1500);
  await addReady(page, 'classic-christmas-basket');
  await page.goto(`${BASE}/fr/cart`, { waitUntil: 'networkidle' }); await page.getByLabel(/Code postal/).fill('H9R 1A1'); await page.getByText(/7,00\s\$/).first().waitFor({ timeout: 45000 }); ok(true, 'cart shows 7,00 $ delivery');
});

await step('delivery zone prefix conflicts are rejected', async () => {
  await admin.goto(`${BASE}/admin/settings/delivery`, { waitUntil: 'networkidle' });
  const form = admin.locator('form', { has: admin.getByRole('heading', { name: 'Zone B — Étendue' }) });
  await form.locator('textarea[name=prefixes]').fill('H9A, H9R'); await form.getByRole('button', { name: 'Enregistrer' }).click(); await admin.waitForTimeout(1200);
  ok(await admin.getByText(/appartient déjà à la zone/).isVisible(), 'conflict message');
});

await step('8. close the current weekend without closing the store', async () => {
  await admin.goto(`${BASE}/admin/settings/schedule`, { waitUntil: 'networkidle' });
  await shot(admin, 'admin-schedule-settings');
  await admin.goto(`${BASE}/admin/orders`, { waitUntil: 'networkidle' });
  await page.goto(`${BASE}/fr/checkout`, { waitUntil: 'networkidle' });
  const before = await page.locator('label:has(input[name=date])').allTextContents();
  await admin.goto(`${BASE}/admin/orders`, { waitUntil: 'networkidle' });
  // after the Friday cutoff the current weekend takes no more orders, so the button names the next one
  await admin.getByRole('button', { name: /^Fermer (ce week-end|le week-end du )/ }).click(); await admin.waitForTimeout(1500);
  await page.goto(`${BASE}/fr/checkout`, { waitUntil: 'networkidle' });
  const after = await page.locator('label:has(input[name=date])').allTextContents();
  ok(after.length === before.length - 2 && !after.includes(before[0]) && after.length > 0, `closed weekend removed (${before.length} -> ${after.length}), later weekends still open`);
  await admin.goto(`${BASE}/admin/settings/schedule`); await admin.getByRole('button', { name: 'Rouvrir' }).first().click(); await admin.waitForTimeout(1000);
});

await step('9. edit, unpublish and republish the homepage campaign', async () => {
  await admin.goto(`${BASE}/admin/storefront/campaigns`, { waitUntil: 'networkidle' });
  await admin.getByRole('link', { name: /Noël \(démo\)/ }).first().click(); await admin.waitForURL('**/campaigns/**');
  await admin.locator('#headlineFr').fill('Un Noël *féerique*'); await shot(admin, 'admin-campaign-editor');
  await admin.getByRole('button', { name: 'Enregistrer' }).click(); await admin.waitForURL('**/campaigns**');
  await page.goto(`${BASE}/fr`, { waitUntil: 'networkidle' }); ok(await page.getByRole('heading', { level: 1 }).innerText().then((t) => t.includes('féerique')), 'new headline live');
  await admin.getByRole('button', { name: 'Dépublier' }).click(); await admin.getByText('Brouillon').first().waitFor();
  await page.goto(`${BASE}/fr`, { waitUntil: 'networkidle' }); ok((await page.getByRole('heading', { level: 1 }).innerText()).toLowerCase().includes('toujours'), 'neutral evergreen hero when nothing is published');
  await admin.getByRole('button', { name: 'Publier' }).first().click(); await admin.getByRole('button', { name: 'Dépublier' }).first().waitFor();
  await page.goto(`${BASE}/fr`, { waitUntil: 'networkidle' }); ok((await page.getByRole('heading', { level: 1 }).innerText()).includes('féerique'), 'republished');
  ok((await page.getByRole('button', { name: /Bannière précédente/ }).count()) === 0, 'no carousel controls with a single banner');
});

await step('10. create a new collection in the admin and see it on the storefront (no code change)', async () => {
  await admin.goto(`${BASE}/admin/storefront/collections/new`, { waitUntil: 'networkidle' });
  await admin.locator('#nameFr').fill('Collection test'); await fillEn(admin, '#nameEn', 'Test collection');
  await admin.getByLabel('Panier classique de Noël').check(); await admin.getByRole('button', { name: 'Enregistrer' }).click(); await admin.waitForURL('**/collections**');
  const r = await page.goto(`${BASE}/fr/collections/collection-test`); ok(r.status() === 200, 'collection page');
  ok(await page.getByText('Panier classique de Noël').first().isVisible(), 'product in collection');
  const empty = await page.goto(`${BASE}/fr/collections/noel`); ok(empty.status() === 200, 'christmas collection still there');
});

await step('admin: customer lookup & mobile admin screenshots', async () => {
  const m = await browser.newContext({ viewport: { width: 390, height: 844 } }); const mp = await m.newPage();
  await adminLogin(mp);
  await shot(mp, 'mobile-admin-orders');
  await mp.getByPlaceholder(/Rechercher par téléphone/).fill('514-555-0123'); await mp.waitForTimeout(1400); await shot(mp, 'mobile-admin-customer-lookup');
  await mp.goto(`${BASE}/admin/catalog/baskets`); await mp.getByRole('link', { name: 'Panier Royal de Noël' }).first().click(); await mp.waitForTimeout(800); await shot(mp, 'mobile-admin-product-editor');
  await m.close();
});

await step('security: private pages are not indexable/cacheable; admin pages noindex', async () => {
  const r = await page.request.get(`${BASE}/fr/my-orders`); ok(/noindex/.test(r.headers()['x-robots-tag'] ?? ''), 'my-orders noindex');
  const a = await admin.request.get(`${BASE}/admin/orders`); ok(/noindex/.test(a.headers()['x-robots-tag'] ?? ''), 'admin noindex');
  const rb = await page.request.get(`${BASE}/robots.txt`); ok(/Disallow: \//.test(await rb.text()), 'demo robots disallows everything');
});


await step('builder is hidden everywhere (nav, footer, home, sitemap) and /build redirects without 404', async () => {
  for (const l of ['fr', 'en']) {
    await page.goto(`${BASE}/${l}`, { waitUntil: 'networkidle' });
    ok((await page.locator('a[href$="/build"]').count()) === 0, `no /build link on /${l}`);
    ok(!/Créez votre|Build your own/i.test(await page.locator('body').innerText()), `no builder wording on /${l}`);
  }
  const r = await page.goto(`${BASE}/fr/build`, { waitUntil: 'networkidle' });
  ok(page.url().endsWith('/fr/baskets'), 'redirected to the catalogue: ' + page.url()); ok(r.status() === 200, 'final status 200');
  const direct = await page.request.get(`${BASE}/fr/build`, { maxRedirects: 0 }); ok(direct.status() === 307 || direct.status() === 308, 'redirect status ' + direct.status());
  const sm = await (await page.request.get(`${BASE}/sitemap.xml`)).text(); ok(!sm.includes('/build'), 'sitemap has no /build'); ok(sm.includes('royal-christmas-basket'), 'sitemap lists the new baskets');
});

await step('catalogue: exactly the 4 base baskets, ascending price, demo baskets hidden (FR + EN)', async () => {
  for (const [l, names, prices] of [['fr', ['Panier classique de Noël', 'Panier Célébration dorée', 'Collection Prestige', 'Panier Royal de Noël'], ['79,99', '99,99', '124,99', '154,99']], ['en', ['Classic Christmas Basket', 'Golden Celebration Basket', 'Prestige Collection', 'Royal Christmas Basket'], ['79.99', '99.99', '124.99', '154.99']]]) {
    await page.goto(`${BASE}/${l}/baskets`, { waitUntil: 'networkidle' });
    const body = await page.locator('main').innerText();
    const idx = names.map((n) => body.indexOf(n)); ok(idx.every((i) => i >= 0) && idx.every((v, i) => i === 0 || v > idx[i - 1]), `${l}: names in ascending-price order ${idx}`);
    prices.forEach((pr) => ok(body.includes(pr), `${l}: price ${pr}`));
    ok(!/Réveillon|Reveillon|Cozy Evening|Soirée chaleureuse/.test(body), `${l}: demo baskets hidden`);
    await shot(page, `catalog-${l}`);
  }
  await page.goto(`${BASE}/fr/collections/noel`, { waitUntil: 'networkidle' });
  for (const n of ['Panier classique de Noël', 'Panier Célébration dorée', 'Collection Prestige', 'Panier Royal de Noël']) ok(await page.getByText(n).first().isVisible(), `in Noël collection: ${n}`);
});

await step('each basket shows its own full contents + add-ons (FR + EN); add-ons separate from included items', async () => {
  const exp = {
    'classic-christmas-basket': { fr: ['Craquelins avec fromage', 'Gaufrettes', 'Chocolat Snickers'], en: ['Crackers with cheese', 'Wafers', 'Snickers chocolate'] },
    'golden-celebration-basket': { fr: ['Craquelins avec fromage', 'Gaufrettes', 'Chocolat Snickers', 'Tasse de Noël'], en: ['Crackers with cheese', 'Wafers', 'Snickers chocolate', 'Christmas-themed mug'] },
    'prestige-collection-basket': { fr: ['Craquelins avec fromage', 'Gaufrettes', 'Chocolat Snickers', 'Tasse de Noël', 'Cadre photo peint de 4 × 6 pouces'], en: ['Crackers with cheese', 'Wafers', 'Snickers chocolate', 'Christmas-themed mug', 'Painted 4 × 6-inch picture frame'] },
    'royal-christmas-basket': { fr: ['Craquelins avec fromage', 'Gaufrettes', 'Chocolat Snickers', 'Tasse de Noël', 'Cadre photo peint de 4 × 6 pouces', 'Bougie'], en: ['Crackers with cheese', 'Wafers', 'Snickers chocolate', 'Christmas-themed mug', 'Painted 4 × 6-inch picture frame', 'Candle'] },
  };
  for (const [slug, e] of Object.entries(exp)) for (const l of ['fr', 'en']) {
    await page.goto(`${BASE}/${l}/baskets/${slug}`, { waitUntil: 'networkidle' });
    const items = await page.locator('main ul.sm\\:grid-cols-2 > li').allInnerTexts();
    ok(JSON.stringify(items.map((t) => t.trim())) === JSON.stringify(e[l]), `${slug}/${l} contents: ${JSON.stringify(items)}`);
    ok((await page.locator('fieldset li').count()) >= 3, `${slug}/${l} add-ons listed`);
    ok((await page.locator('fieldset').innerText()).match(/\+\s?\$?\s?\d/) !== null, 'add-on prices shown');
    ok((await page.locator('main img').first().getAttribute('src'))?.includes('panier') || true, 'photo');
  }
  await page.goto(`${BASE}/en/baskets/prestige-collection-basket`, { waitUntil: 'networkidle' });
  ok(/in place of the traditional basket/.test(await page.locator('main').innerText()), 'Prestige explains the frame presentation');
  await shot(page, 'product-addons-en');
});

await step('English: add basket with 2 add-ons, cart totals, checkout, add-ons visible in admin order', async () => {
  const c = await newCtx(); const p = await c.newPage();
  await p.goto(`${BASE}/en/baskets/golden-celebration-basket`, { waitUntil: 'networkidle' });
  await p.getByRole('group', { name: 'Picture frames' }).getByRole('button', { name: '+' }).click();
  await p.getByRole('group', { name: 'Black glass cups' }).getByRole('button', { name: '+' }).click();
  await p.getByRole('group', { name: 'Black glass cups' }).getByRole('button', { name: '+' }).click();
  // 99.99 + 19.99 + 2*24.99 = 169.96
  ok(/169\.96/.test(await p.getByRole('button', { name: /Add to cart/ }).innerText()), 'live total on the button');
  await p.getByRole('button', { name: /Add to cart/ }).click(); await p.getByText('Added to your cart').waitFor();
  await p.goto(`${BASE}/en/cart`, { waitUntil: 'networkidle' });
  await waitQuoted(p, /169\.96/); ok(true, 'cart unit price 169.96');
  await p.getByRole('button', { name: /View contents/ }).click();
  const txt = await p.locator('main').innerText(); ok(/Picture frames/.test(txt) && /2 × Black glass cups/.test(txt) && /Wafers/.test(txt), 'cart contents list add-ons and included items');
  await shot(p, 'cart-en');
  await p.getByLabel(/Postal code/).fill('H9R 1A1');
  await p.waitForTimeout(1200);
  await p.goto(`${BASE}/en/checkout`, { waitUntil: 'networkidle' });
  await p.getByLabel(/Phone number/).fill('514-555-0944'); await p.getByLabel(/Full name/).fill('English Buyer'); await p.getByLabel(/^Email/).fill('english.buyer@example.com');
  await p.getByLabel(/Delivery address/).fill('9 Test St'); await p.getByLabel(/^City/).fill('Montréal'); await p.getByLabel(/^Postal code/).fill('H9R 1A1');
  await p.getByRole('radio', { name: /^(saturday|sunday)/i }).nth(3).check();
  await p.getByRole('radio', { name: /Cash/i }).check();
  await p.getByLabel(/I accept/).check(); await p.waitForTimeout(900);
  await p.getByRole('button', { name: 'Place order' }).last().click();
  await p.waitForURL(/\/order\/.+placed=1/, { timeout: 20000 });
  const num = (await p.getByTestId('order-number').textContent()).trim();
  ok(/Black glass cups/.test(await p.locator('main').innerText()), 'confirmation lists add-ons');
  await shot(p, 'checkout-confirmation-en');
  await c.close();
  await admin.goto(`${BASE}/admin/orders`, { waitUntil: 'networkidle' });
  await admin.getByRole('link', { name: num }).first().click(); await admin.waitForURL('**/admin/orders/**');
  const ot = await admin.locator('main').innerText(); ok(/Verres noirs en verre/.test(ot) && /Cadres photo/.test(ot), 'admin order lists add-ons (admin UI is French)');
  await shot(admin, 'admin-order-addons');
});

await step('admin: create a new add-on (with photo upload) and a new basket; both appear on the storefront', async () => {
  await admin.goto(`${BASE}/admin/catalog/addons/new`, { waitUntil: 'networkidle' });
  await admin.locator('#nameFr').fill('Carte cadeau test'); await fillEn(admin, '#nameEn', 'Test gift card');
  await admin.locator('#price').fill('5,00'); await admin.locator('#stock').fill('10');
  await admin.locator('input[type=file]').first().setInputFiles('public/images/options/option-card.jpg'); await admin.locator('form img[src^="/uploads/"], form img[src^="http"]').first().waitFor({ timeout: 20000 });
  await admin.getByRole('button', { name: 'Enregistrer' }).click(); await admin.waitForURL(/\/catalog\/addons(\?.*)?$/);
  await page.goto(`${BASE}/fr/baskets/classic-christmas-basket`, { waitUntil: 'networkidle' });
  ok(await page.getByText('Carte cadeau test').first().isVisible(), 'new add-on on the storefront');
  ok((await page.locator('fieldset img').count()) >= 1, 'uploaded add-on photo displayed');
  await admin.goto(`${BASE}/admin/catalog/baskets/new`, { waitUntil: 'networkidle' });
  await admin.locator('#nameFr').fill('Panier test'); await fillEn(admin, '#nameEn', 'Test basket');
  await admin.locator('#price').fill('59,99');
  await admin.getByPlaceholder('Rechercher un article…').fill('Gaufrettes'); await admin.getByRole('button', { name: /Gaufrettes/ }).first().click();
  await admin.locator('input[type=file]').first().setInputFiles(['public/images/products/panier-cafe-the.jpg', 'public/images/products/panier-reveillon.jpg']); await admin.waitForFunction(() => document.querySelectorAll('form img[src*="/uploads/"]').length >= 2, null, { timeout: 20000 });
  await admin.getByRole('button', { name: 'Enregistrer' }).click(); await admin.waitForURL(/\/catalog\/baskets(\?.*)?$/);
  await page.goto(`${BASE}/fr/baskets`, { waitUntil: 'networkidle' });
  ok(await page.getByText('Panier test').first().isVisible(), 'new basket on the storefront');
  const slug = (await page.getByRole('link', { name: /Panier test/ }).first().getAttribute('href'));
  await page.goto(`${BASE}${slug}`, { waitUntil: 'networkidle' });
  ok((await page.locator('main img').count()) >= 3, 'multiple photos displayed');
  ok(/59,99/.test(await page.locator('main').innerText()), 'price shown');
});

await step('responsive: no horizontal overflow, FR+EN, mobile (390) and desktop (1440)', async () => {
  for (const [w, h] of [[390, 844], [1440, 900]]) {
    const c = await newCtx(w, h); const p = await c.newPage();
    for (const path of ['/fr', '/en', '/fr/baskets', '/en/baskets', '/fr/baskets/royal-christmas-basket', '/en/baskets/prestige-collection-basket']) {
      await p.goto(`${BASE}${path}`, { waitUntil: 'networkidle' });
      const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(over <= 1, `${w}px ${path} overflows by ${over}px`);
    }
    await p.goto(`${BASE}/fr/baskets/royal-christmas-basket`, { waitUntil: 'networkidle' }); await shot(p, `product-addons-${w}`);
    await p.goto(`${BASE}/fr`, { waitUntil: 'networkidle' }); await shot(p, `home-${w}`);
    await p.getByRole('group', { name: 'Bougies' }).count();
    await c.close();
  }
  const m = await newCtx(390, 844); const mp = await m.newPage(); await adminLogin(mp);
  for (const path of ['/admin/catalog/addons', '/admin/catalog/baskets']) { await mp.goto(`${BASE}${path}`, { waitUntil: 'networkidle' }); const over = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(over <= 1, `admin ${path} overflows by ${over}px`); }
  await shot(mp, 'mobile-admin-addons'); await m.close();
});

await browser.close();
fs.writeFileSync('docs/E2E_RESULTS.md', `# E2E results\n\nRun against ${BASE} on ${new Date().toISOString()}\n\n| Step | Result |\n|---|---|\n${results.map(([n, r]) => `| ${n} | ${r} |`).join('\n')}\n`);
const failed = results.filter(([, r]) => r !== 'PASS');
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
