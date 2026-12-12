// Các phần tĩnh của trang giới thiệu: kiểm chứng, giới thiệu chat, hỏi đáp, chân trang.
import { useState } from 'react';
import { Link } from 'react-router';
import { Trans, useTranslation } from 'react-i18next';
import { ArrowRight, Scissors } from 'lucide-react';
import { cn } from '@/lib/utils';
import { BENCHMARK_ROWS, FAQ_IDS } from './data';

const COLS = ['config', 'money', 'files', 'leak', 'work'] as const;

export function ProofSection() {
  const { t } = useTranslation('landing');
  return (
    <section id="kiem-chung" className="bg-gradient-to-b from-draft-bg via-draft-dark/95 to-draft-dark pt-24 pb-24 text-draft-paper">
      <div className="mx-auto max-w-5xl space-y-10 px-5 sm:px-10">
        <div className="grid grid-cols-1 items-end gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="font-draft-mono text-[10px] tracking-widest text-draft-orange uppercase">{t('proof.eyebrow')}</div>
            <h2 className="text-3xl leading-tight font-semibold tracking-tight sm:text-5xl">{t('proof.title')}</h2>
          </div>
          <p className="text-sm leading-relaxed text-draft-subtle lg:col-span-5">
            {t('proof.intro')}
          </p>
        </div>
        <div className="overflow-hidden rounded-2xl border border-draft-dark-line bg-draft-dark-card/80">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left">
              <thead>
                <tr className="border-b border-draft-dark-line font-draft-mono text-[11px] tracking-wider text-draft-subtle uppercase">
                  {COLS.map((c) => (
                    <th key={c} className="px-5 py-4 font-medium">
                      {t(`proof.cols.${c}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-draft-dark-line text-sm">
                {BENCHMARK_ROWS.map((r) => (
                  <tr key={r.id} className={r.highlight ? 'bg-draft-orange/15 font-semibold text-white' : 'text-draft-line'}>
                    <td className="px-5 py-4">
                      <span className="flex items-center gap-2">
                        {r.highlight && <span className="size-2 rounded-full bg-draft-orange" />}
                        {t(`proof.rows.${r.id}.config`)}
                      </span>
                    </td>
                    <td className={cn('px-5 py-4 font-draft-mono', r.lostMoney && 'text-draft-orange')}>{t(`proof.rows.${r.id}.money`)}</td>
                    <td className={cn('px-5 py-4 font-draft-mono', r.lostFiles && 'text-draft-orange')}>{t(`proof.rows.${r.id}.files`)}</td>
                    <td className={cn('px-5 py-4 font-draft-mono', r.leaked && 'text-draft-orange')}>{t(`proof.rows.${r.id}.leak`)}</td>
                    <td className={cn('px-5 py-4 font-draft-mono', r.highlight && 'text-emerald-400')}>{t(`proof.rows.${r.id}.work`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}

// Một tin nhắn bị "xé" làm đôi: nửa trên bạn gõ, nửa dưới mô hình nhận.
export function ChatTeaser() {
  const { t } = useTranslation('landing');
  return (
    <section className="bg-draft-dark pb-24 text-draft-paper">
      <div className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-10 px-5 sm:px-10 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="font-draft-mono text-[10px] tracking-widest text-draft-orange uppercase">{t('teaser.eyebrow')}</div>
          <h2 className="text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">{t('teaser.title')}</h2>
          <p className="text-sm leading-relaxed text-draft-subtle">
            {t('teaser.body')}
          </p>
          <Link
            to="/chat"
            className="inline-flex items-center gap-2 rounded-xl bg-draft-orange px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-draft-orange-hover"
          >
            {t('teaser.openChat')}
            <ArrowRight className="size-4" />
          </Link>
        </div>

        <div className="relative font-draft-mono text-xs" aria-hidden="true">
          <div className="rounded-t-2xl border border-b-0 border-draft-dark-line bg-draft-dark-card p-5">
            <div className="mb-2 text-[10px] tracking-widest text-draft-subtle">{t('teaser.youType')}</div>
            <p className="text-sm leading-relaxed text-draft-paper">
              {t('teaser.typed')}
            </p>
          </div>
          {/* Đường xé */}
          <div className="relative flex items-center gap-2 py-1 text-draft-orange">
            <Scissors className="size-3.5 -rotate-90" />
            <span className="h-px flex-1 border-t border-dashed border-draft-orange" />
            <span className="text-[10px] tracking-widest">{t('teaser.cut')}</span>
          </div>
          <div className="hatch-orange rounded-b-2xl border border-t-0 border-draft-orange/40 bg-draft-dark-card p-5">
            <div className="mb-2 text-[10px] tracking-widest text-draft-orange">{t('teaser.modelGets')}</div>
            <p className="text-sm leading-relaxed text-draft-paper">
              <Trans t={t} i18nKey="teaser.received" components={{ tag: <span className="rounded bg-draft-orange/25 px-0.5 text-draft-orange" /> }} />
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function FaqSection() {
  const { t } = useTranslation('landing');
  const [open, setOpen] = useState(0);
  return (
    <section id="hoi-dap" className="border-t border-draft-line bg-draft-paper py-20">
      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-8 px-5 sm:px-10 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <div className="font-draft-mono text-[10px] tracking-widest text-draft-orange uppercase">{t('faq.eyebrow')}</div>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-draft-ink">{t('faq.title')}</h2>
        </div>
        <div className="divide-y divide-draft-line border-y border-draft-line lg:col-span-8">
          {FAQ_IDS.map((id, i) => (
            <div key={id} className="py-4">
              <button type="button" onClick={() => setOpen(open === i ? -1 : i)} aria-expanded={open === i} className="flex w-full items-start gap-3 py-1 text-left">
                <span className="mt-0.5 shrink-0 font-draft-mono text-xs text-draft-orange">[ {open === i ? '−' : '+'} ]</span>
                <span className="text-sm font-medium text-draft-ink sm:text-base">{t(`faq.items.${id}.q`)}</span>
              </button>
              {open === i && <p className="animate-enter mt-3 pl-11 text-sm leading-relaxed text-draft-muted">{t(`faq.items.${id}.a`)}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
