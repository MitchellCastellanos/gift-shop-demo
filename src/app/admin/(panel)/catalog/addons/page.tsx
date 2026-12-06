import Link from 'next/link';
import { Plus } from 'lucide-react';
import { getT } from '@/i18n/server';
import { prisma } from '@/lib/db';
import { available } from '@/lib/catalog';
import { loc } from '@/lib/i18n-labels';
import { formatMoney } from '@/lib/money';
import { Flash } from '@/components/admin/ui';
import { Img } from '@/components/ui';

export default async function AddOnsList({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { t, locale } = await getT();
  const comps = await prisma.component.findMany({ where: { kind: 'ADDON' }, orderBy: [{ archived: 'asc' }, { sortOrder: 'asc' }, { nameFr: 'asc' }] });
  return (
    <>
      <Flash ok={sp.ok} error={sp.error} />
      <p className="mb-4 text-sm text-muted">{t('a.addons.help')}</p>
      <div className="mb-4 flex justify-end"><Link href="/admin/catalog/addons/new" className="btn-emerald"><Plus size={18} aria-hidden /> {t('a.addons.add')}</Link></div>
      {comps.length === 0 ? <div className="rounded-lg border border-dashed border-gold-line bg-white p-10 text-center">{t('a.addons.empty')}</div> : (
        <ul className="divide-y divide-gold-line/60 rounded-lg border border-gold-line bg-white">
          {comps.map((c) => (
            <li key={c.id} className={`flex items-center gap-3 p-2.5 ${c.archived ? 'opacity-60' : ''}`}>
              <Img src={c.imageUrl} alt="" ratio="1 / 1" className="h-14 w-14 shrink-0 rounded border border-gold-line" />
              <div className="min-w-0 flex-1"><Link href={`/admin/catalog/addons/${c.id}`} className="font-medium text-emerald underline-offset-2 hover:underline">{loc(c, 'name', locale)}</Link><p className="text-sm text-muted">{formatMoney(c.priceCents, locale)} · {t('a.stock.avail', { n: available(c) })}{c.archived ? ` · ${t('a.archived')}` : !c.active ? ` · ${t('a.inactive')}` : ''}</p></div>
              <Link href={`/admin/catalog/addons/${c.id}`} className="btn-outline btn-sm">{t('a.edit')}</Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
