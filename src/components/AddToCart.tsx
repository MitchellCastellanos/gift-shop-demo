'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Minus, Plus, Check } from 'lucide-react';
import { useCart, newId } from './CartProvider';
import { useI18n } from '@/i18n/client';
import { formatMoney } from '@/lib/money';

export function QtyStepper({ value, onChange, min = 1, max = 20, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="inline-flex items-center rounded border border-emerald/30 bg-white" role="group" aria-label={label}>
      <button type="button" className="flex h-11 w-11 items-center justify-center disabled:opacity-40" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="−"><Minus size={16} aria-hidden /></button>
      <span className="w-9 select-none text-center font-semibold" aria-live="polite">{value}</span>
      <button type="button" className="flex h-11 w-11 items-center justify-center disabled:opacity-40" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="+"><Plus size={16} aria-hidden /></button>
    </div>
  );
}

export type AddOnOption = { id: string; name: string; image: string | null; priceCents: number; available: number };

export function AddToCart({ productId, stock, priceCents, addOns = [] }: { productId: string; stock: number; priceCents: number; addOns?: AddOnOption[] }) {
  const { t, locale } = useI18n();
  const cart = useCart();
  const [qty, setQty] = useState(1);
  const [msg, setMsg] = useState('');
  const [added, setAdded] = useState(false);
  const [picked, setPicked] = useState<Record<string, number>>({});
  const pickedLines = Object.entries(picked).filter(([, q]) => q > 0).map(([componentId, quantity]) => ({ componentId, quantity }));
  const unit = priceCents + pickedLines.reduce((s, l) => s + (addOns.find((a) => a.id === l.componentId)?.priceCents ?? 0) * l.quantity, 0);
  if (stock <= 0) return <p role="status" className="rounded border border-red-300 bg-red-50 px-4 py-3 text-red-900">{t('product.unavailableMsg')}</p>;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <span className="text-sm font-medium">{t('cart.quantity')}</span>
        <QtyStepper value={qty} onChange={setQty} max={Math.min(20, stock)} label={t('cart.quantity')} />
        {stock <= 3 && <span className="text-sm text-amber-800">{t('product.fewLeft', { n: stock })}</span>}
      </div>
      {addOns.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="label">{t('addons.title')}</legend>
          <p className="text-sm text-muted">{t('addons.help')}</p>
          <ul className="grid gap-2">
            {addOns.map((a) => (
              <li key={a.id} className="flex items-center gap-3 rounded border border-gold-line bg-white p-2.5">
                {a.image ? <img src={a.image} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded border border-gold-line object-cover" /> : <div className="h-14 w-14 shrink-0 rounded border border-gold-line bg-champagne" aria-hidden />}
                <div className="min-w-0 flex-1"><p className="font-medium leading-snug">{a.name}</p><p className="text-sm text-emerald">+{formatMoney(a.priceCents, locale)}</p></div>
                {a.available > 0 ? <QtyStepper value={picked[a.id] ?? 0} min={0} max={Math.min(5, a.available)} onChange={(n) => setPicked({ ...picked, [a.id]: n })} label={a.name} /> : <span className="text-sm text-danger">{t('product.soldOut')}</span>}
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <div>
        <label htmlFor="gm" className="label">{t('gift.label')} <span className="font-normal text-muted">({t('common.optional')})</span></label>
        <textarea id="gm" rows={3} maxLength={400} value={msg} onChange={(e) => setMsg(e.target.value)} className="input" placeholder={t('gift.placeholder')} />
      </div>
      <button type="button" className="btn-emerald w-full sm:w-auto sm:min-w-[260px]" onClick={() => { cart.add({ id: newId(), kind: 'READY', productId, quantity: qty, giftMessage: msg, addOns: pickedLines, seenUnitCents: unit }); setAdded(true); setQty(1); setPicked({}); }}>
        {t('product.addToCart')}{pickedLines.length > 0 ? ` — ${formatMoney(unit * qty, locale)}` : ''}
      </button>
      {added && (
        <p role="status" className="flex flex-wrap items-center gap-3 rounded border border-emerald/30 bg-emerald-soft px-4 py-3 text-emerald">
          <Check size={18} aria-hidden /> {t('product.added')} <Link href={`/${locale}/cart`} className="font-semibold underline">{t('product.viewCart')}</Link>
        </p>
      )}
    </div>
  );
}
