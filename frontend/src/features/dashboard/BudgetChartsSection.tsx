import { useMemo, useState } from 'react';
import { Card, Chip, Tabs } from '@heroui/react';
import { BarChart3, PieChart, Table2 } from 'lucide-react';
import type { BucketKind, DashboardSummary } from '../../shared/types/finance';
import {
  BUCKET_KIND_META,
  formatCop,
  getBucketIcon,
} from '../../shared/utils/cop';

interface DonutSlice {
  id: string;
  label: string;
  amount: number;
  color: string;
}

interface BudgetChartsSectionProps {
  summary: DashboardSummary;
}

export function BudgetChartsSection({ summary }: BudgetChartsSectionProps) {
  const [chartTab, setChartTab] = useState<'donut' | 'bars' | 'table'>('donut');
  const [selectedSliceId, setSelectedSliceId] = useState<string | null>(null);
  const { totals, buckets, guidance } = summary;

  const slices = useMemo<DonutSlice[]>(() => {
    const groups: Record<BucketKind, number> = {
      OBLIGATION: 0,
      ESSENTIAL: 0,
      SAVINGS: 0,
      DISCRETIONARY: 0,
    };

    for (const bucket of buckets) {
      groups[bucket.kind] += bucket.allocatedAmount;
    }

    const items: DonutSlice[] = [
      {
        id: 'OBLIGATION',
        label: 'Pagos fijos',
        amount: groups.OBLIGATION,
        color: BUCKET_KIND_META.OBLIGATION.hex,
      },
      {
        id: 'ESSENTIAL',
        label: 'Variables',
        amount: groups.ESSENTIAL,
        color: BUCKET_KIND_META.ESSENTIAL.hex,
      },
      {
        id: 'SAVINGS',
        label: 'Ahorro',
        amount: groups.SAVINGS,
        color: BUCKET_KIND_META.SAVINGS.hex,
      },
      {
        id: 'DISCRETIONARY',
        label: 'Gasto libre',
        amount: groups.DISCRETIONARY,
        color: BUCKET_KIND_META.DISCRETIONARY.hex,
      },
    ];

    if (totals.unallocatedIncome > 0) {
      items.push({
        id: 'UNALLOCATED',
        label: 'Sin asignar',
        amount: totals.unallocatedIncome,
        color: '#94a3b8',
      });
    }

    return items.filter((item) => item.amount > 0);
  }, [buckets, totals.unallocatedIncome]);

  const donutTotal = slices.reduce((sum, s) => sum + s.amount, 0);
  const activeSlice =
    slices.find((s) => s.id === selectedSliceId) ?? slices[0] ?? null;

  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    if (donutTotal <= 0) return [];
    let offsetAcc = 0;
    return slices.map((slice) => {
      const length = (slice.amount / donutTotal) * circumference;
      const segment = {
        ...slice,
        length,
        offset: -offsetAcc,
        percent: Math.round((slice.amount / donutTotal) * 100),
      };
      offsetAcc += length;
      return segment;
    });
  }, [slices, donutTotal, circumference]);

  return (
    <Card className="wallet-card rounded-3xl p-4 sm:p-5">
      <Card.Header className="flex flex-col gap-3 p-0 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Card.Title className="font-display text-base font-bold text-slate-900">
            Análisis y gráficas
          </Card.Title>
          <Card.Description className="text-xs text-slate-500">
            Visualiza cómo se reparte tu salario y qué sobres están cerca del
            tope
          </Card.Description>
        </div>

        <Tabs
          selectedKey={chartTab}
          onSelectionChange={(key) =>
            setChartTab(key as 'donut' | 'bars' | 'table')
          }
          variant="secondary"
          className="w-full sm:w-auto"
        >
          <Tabs.ListContainer className="w-full rounded-2xl bg-slate-100 p-1">
            <Tabs.List
              aria-label="Vistas de gráficas"
              className="grid w-full grid-cols-3 sm:flex"
            >
              <Tabs.Tab
                id="donut"
                className="justify-center gap-1.5 px-3 text-xs font-semibold text-slate-700"
              >
                <PieChart className="h-3.5 w-3.5" />
                Reparto
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab
                id="bars"
                className="justify-center gap-1.5 px-3 text-xs font-semibold text-slate-700"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Topes
                <Tabs.Indicator />
              </Tabs.Tab>
              <Tabs.Tab
                id="table"
                className="justify-center gap-1.5 px-3 text-xs font-semibold text-slate-700"
              >
                <Table2 className="h-3.5 w-3.5" />
                Tabla
                <Tabs.Indicator />
              </Tabs.Tab>
            </Tabs.List>
          </Tabs.ListContainer>
        </Tabs>
      </Card.Header>

      <Card.Content className="p-0">
        {chartTab === 'donut' && (
          <div className="flex flex-col items-center gap-5 sm:flex-row">
            <div className="relative h-44 w-44 shrink-0">
              <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="18"
                />
                {segments.map((seg) => {
                  const isActive = activeSlice?.id === seg.id;
                  return (
                    <circle
                      key={seg.id}
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isActive ? 22 : 18}
                      strokeDasharray={`${seg.length} ${circumference}`}
                      strokeDashoffset={seg.offset}
                      className="cursor-pointer transition-all duration-200"
                      onMouseEnter={() => setSelectedSliceId(seg.id)}
                      onClick={() => setSelectedSliceId(seg.id)}
                    />
                  );
                })}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
                <span className="text-[11px] font-medium text-slate-500">
                  {activeSlice ? activeSlice.label : 'Total'}
                </span>
                <strong className="font-display text-sm font-bold text-slate-900 tabular-cop">
                  {activeSlice
                    ? formatCop(activeSlice.amount)
                    : formatCop(donutTotal)}
                </strong>
              </div>
            </div>

            <div className="w-full flex-1 space-y-2 text-xs">
              {segments.map((seg) => {
                const isActive = activeSlice?.id === seg.id;
                return (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => setSelectedSliceId(seg.id)}
                    className={`flex w-full items-center justify-between rounded-2xl border px-3 py-2.5 text-left transition ${
                      isActive
                        ? 'border-slate-300 bg-slate-50 shadow-xs'
                        : 'border-transparent bg-slate-50/50 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 font-medium text-slate-700">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: seg.color }}
                      />
                      {seg.label}
                    </span>
                    <span className="font-display font-bold text-slate-900 tabular-cop">
                      {seg.percent}% · {formatCop(seg.amount)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {chartTab === 'bars' && (
          <div className="space-y-3.5">
            {buckets.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                No hay sobres para graficar todavía.
              </p>
            ) : (
              buckets.map((bucket) => {
                const meta = BUCKET_KIND_META[bucket.kind];
                const Icon = getBucketIcon(bucket.name, bucket.kind);
                const usedTotal = bucket.spentAmount + bucket.overflowDeducted;
                const maxScale = Math.max(bucket.allocatedAmount, usedTotal, 1);
                const limitPos = Math.round(
                  (bucket.allocatedAmount / maxScale) * 100,
                );
                const baseUsedWidth = Math.round(
                  (Math.min(usedTotal, bucket.allocatedAmount) / maxScale) * 100,
                );
                const overWidth = Math.max(
                  0,
                  Math.round(
                    ((usedTotal - bucket.allocatedAmount) / maxScale) * 100,
                  ),
                );

                return (
                  <div key={bucket.id} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-lg ${meta.iconWrapClass}`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        {bucket.name}
                      </span>
                      <span className="font-medium text-slate-600 tabular-cop">
                        <strong className="text-slate-900">
                          {formatCop(usedTotal)}
                        </strong>{' '}
                        / {formatCop(bucket.allocatedAmount)}
                        {bucket.overspentAmount > 0 && (
                          <strong className="ml-1.5 text-rose-600">
                            (+{formatCop(bucket.overspentAmount)} de Ahorro)
                          </strong>
                        )}
                      </span>
                    </div>

                    <div className="relative h-3.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="absolute inset-y-0 left-0 rounded-full transition-all duration-300"
                        style={{
                          width: `${baseUsedWidth}%`,
                          backgroundColor: meta.hex,
                        }}
                      />
                      {overWidth > 0 && (
                        <div
                          className="absolute inset-y-0 bg-rose-600 transition-all duration-300"
                          style={{
                            left: `${baseUsedWidth}%`,
                            width: `${overWidth}%`,
                          }}
                        />
                      )}
                      {bucket.overspentAmount > 0 && limitPos < 100 && (
                        <div
                          className="absolute inset-y-0 w-0.5 bg-slate-900"
                          style={{ left: `${limitPos}%` }}
                          title="Tope presupuestado"
                        />
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {guidance.savingsDeductedByOverspend > 0 && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 tabular-cop">
                Exceso total absorbido por tus Ahorros este periodo:{' '}
                <strong>
                  {formatCop(guidance.savingsDeductedByOverspend)}
                </strong>
              </div>
            )}
          </div>
        )}

        {chartTab === 'table' && (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Sobre</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">
                    Presupuesto
                  </th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">
                    Gastado
                  </th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">
                    Disponible
                  </th>
                  <th className="px-3.5 py-2.5 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {buckets.map((bucket) => {
                  const meta = BUCKET_KIND_META[bucket.kind];
                  const Icon = getBucketIcon(bucket.name, bucket.kind);
                  const isSavings = bucket.kind === 'SAVINGS';
                  const isFixed = bucket.kind === 'OBLIGATION';

                  let statusLabel = 'En control';
                  let statusColor: 'success' | 'warning' | 'danger' | 'accent' =
                    'accent';

                  if (isSavings) {
                    if (bucket.overflowDeducted > 0 || bucket.spentAmount > 0) {
                      statusLabel = 'Descontado';
                      statusColor = 'warning';
                    } else {
                      statusLabel = 'Intacto';
                      statusColor = 'success';
                    }
                  } else if (bucket.overspentAmount > 0) {
                    statusLabel = 'Excedido (→ Ahorro)';
                    statusColor = 'danger';
                  } else if (isFixed) {
                    statusLabel =
                      bucket.remainingAmount <= 0 ? 'Pagado' : 'Pendiente';
                    statusColor =
                      bucket.remainingAmount <= 0 ? 'success' : 'warning';
                  } else if (bucket.progressPercent >= 85) {
                    statusLabel = 'Cerca del tope';
                    statusColor = 'warning';
                  }

                  return (
                    <tr key={bucket.id} className="hover:bg-slate-50">
                      <td className="px-3.5 py-2.5">
                        <span className="inline-flex items-center gap-2 font-semibold text-slate-900">
                          <span
                            className={`flex h-6 w-6 items-center justify-center rounded-lg ${meta.iconWrapClass}`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </span>
                          {bucket.name}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right text-slate-600 tabular-cop">
                        {formatCop(bucket.allocatedAmount)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-medium text-slate-900 tabular-cop">
                        {formatCop(bucket.spentAmount + bucket.overflowDeducted)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-bold text-slate-900 tabular-cop">
                        {formatCop(bucket.remainingAmount)}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Chip color={statusColor} variant="soft" size="sm">
                          <Chip.Label>{statusLabel}</Chip.Label>
                        </Chip>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card.Content>
    </Card>
  );
}
