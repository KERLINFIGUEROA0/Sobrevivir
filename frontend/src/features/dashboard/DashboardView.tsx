import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Chip, ProgressBar, Skeleton } from '@heroui/react';
import {
  Check,
  Lock,
  PiggyBank,
  Plus,
  Receipt,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { ApiError, apiFetch } from '../../shared/api/client';
import type {
  BucketSummary,
  DashboardSummary,
  TransactionCreateResponse,
  TransactionItem,
} from '../../shared/types/finance';
import {
  BUCKET_KIND_META,
  formatCop,
  formatShortDate,
  getBucketIcon,
} from '../../shared/utils/cop';
import { BudgetChartsSection } from './BudgetChartsSection';

const QUICK_EXPENSE_PRESETS = [12000, 14000, 20000, 50000];

interface DashboardViewProps {
  summary: DashboardSummary | null;
  transactions: TransactionItem[];
  loading: boolean;
  onRefreshData: () => Promise<void>;
  onGoToDistribute: () => void;
  onGoToAllTransactions: () => void;
}

export function DashboardView({
  summary,
  transactions,
  loading,
  onRefreshData,
  onGoToDistribute,
  onGoToAllTransactions,
}: DashboardViewProps) {
  const [activeBucketId, setActiveBucketId] = useState<string | null>(null);
  const [quickAmount, setQuickAmount] = useState('');
  const [quickNote, setQuickNote] = useState('');
  const [savingBucketId, setSavingBucketId] = useState<string | null>(null);
  const [actionAlert, setActionAlert] = useState<{
    status: 'warning' | 'danger' | 'success';
    text: string;
  } | null>(null);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-44 rounded-3xl" />
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!summary) {
    return (
      <Card className="wallet-card rounded-3xl p-7 text-center">
        <Card.Content className="mx-auto max-w-sm space-y-4 p-0">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <Wallet className="h-7 w-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-bold text-slate-900">
              Empieza tu mes en COP
            </h2>
            <p className="text-sm text-slate-600">
              Ingresa tu salario (ej. $ 3.500.000) y repártelo en arriendo,
              recibos, almuerzos, ahorros y libre.
            </p>
          </div>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onPress={onGoToDistribute}
            className="font-semibold"
          >
            <Plus className="h-4 w-4" />
            Crear periodo y distribuir
          </Button>
        </Card.Content>
      </Card>
    );
  }

  const { period, totals, guidance, buckets } = summary;
  const hasDeficit = guidance.deficit > 0;

  const variableBuckets = buckets.filter(
    (b) => b.kind === 'ESSENTIAL' || b.kind === 'DISCRETIONARY',
  );
  const fixedAndSavingsBuckets = buckets.filter(
    (b) => b.kind === 'OBLIGATION' || b.kind === 'SAVINGS',
  );

  function openQuickForm(bucket: BucketSummary, prefillAmount?: number) {
    setActionAlert(null);
    if (activeBucketId === bucket.id && prefillAmount === undefined) {
      setActiveBucketId(null);
      return;
    }
    setActiveBucketId(bucket.id);
    setQuickAmount(prefillAmount ? String(prefillAmount) : '');
    setQuickNote('');
  }

  async function submitBucketExpense(
    bucket: BucketSummary,
    amountValue: number,
    noteValue: string,
  ) {
    setActionAlert(null);
    setSavingBucketId(bucket.id);

    try {
      const description =
        noteValue.trim() ||
        (bucket.kind === 'OBLIGATION' ? `Pago ${bucket.name}` : bucket.name);

      const res = await apiFetch<TransactionCreateResponse>('/transactions', {
        method: 'POST',
        body: JSON.stringify({
          periodId: period.id,
          bucketId: bucket.id,
          type: 'EXPENSE',
          amount: Math.round(amountValue),
          description,
        }),
      });

      if (res.alerts.warning) {
        setActionAlert({ status: 'warning', text: res.alerts.warning });
      }
      setActiveBucketId(null);
      setQuickAmount('');
      setQuickNote('');
      await onRefreshData();
    } catch (err) {
      setActionAlert({
        status: 'danger',
        text:
          err instanceof ApiError
            ? err.message
            : 'No se pudo registrar el gasto',
      });
    } finally {
      setSavingBucketId(null);
    }
  }

  function handleQuickFormSubmit(
    event: FormEvent<HTMLFormElement>,
    bucket: BucketSummary,
  ) {
    event.preventDefault();
    const numeric = Number(quickAmount);
    if (!Number.isFinite(numeric) || numeric < 1) return;
    void submitBucketExpense(bucket, numeric, quickNote);
  }

  async function handleDeleteTransaction(txId: string) {
    setActionAlert(null);
    try {
      await apiFetch(`/transactions/${txId}`, { method: 'DELETE' });
      await onRefreshData();
    } catch (err) {
      setActionAlert({
        status: 'danger',
        text:
          err instanceof ApiError
            ? err.message
            : 'No se pudo eliminar el movimiento',
      });
    }
  }

  function getBucketTransactions(bucketId: string) {
    return transactions
      .filter((tx) => tx.bucketId === bucketId && tx.type === 'EXPENSE')
      .slice(0, 4);
  }

  return (
    <div className="space-y-5">
      {/* Wallet Hero Card */}
      <Card
        className={`overflow-hidden rounded-3xl border-0 p-5 text-white shadow-xl ${
          hasDeficit
            ? 'bg-gradient-to-br from-rose-700 via-rose-600 to-red-700 shadow-rose-900/20'
            : 'bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-700 shadow-emerald-900/20'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white/95 backdrop-blur-xs">
              <TrendingUp className="h-3.5 w-3.5" />
              {hasDeficit ? 'Déficit del periodo' : 'Disponible libre'}
            </span>
            <p className="font-display pt-1 text-3xl font-extrabold tracking-tight sm:text-4xl tabular-cop">
              {hasDeficit
                ? `-${formatCop(guidance.deficit)}`
                : formatCop(guidance.canSpendNow)}
            </p>
            <p className="text-xs text-emerald-50/90">
              {hasDeficit
                ? 'Superaste incluso tu ahorro disponible este mes.'
                : 'Descontando arriendo, recibos, variables y ahorros.'}
            </p>
          </div>

          <Button
            size="sm"
            onPress={onGoToDistribute}
            className="shrink-0 bg-white/15 font-semibold text-white hover:bg-white/25"
          >
            <Plus className="h-4 w-4" />
            Nuevo pago
          </Button>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2 rounded-2xl bg-black/15 p-3 text-xs backdrop-blur-xs">
          <div>
            <span className="block text-[11px] text-white/75">Ingresos</span>
            <strong className="font-display text-sm font-bold text-white tabular-cop">
              {formatCop(totals.totalIncome)}
            </strong>
          </div>
          <div>
            <span className="block text-[11px] text-white/75">Gastado</span>
            <strong className="font-display text-sm font-bold text-white tabular-cop">
              {formatCop(totals.totalSpent)}
            </strong>
          </div>
          <div>
            <span className="block text-[11px] text-white/75">En cuenta</span>
            <strong className="font-display text-sm font-bold text-white tabular-cop">
              {formatCop(totals.cashRemaining)}
            </strong>
          </div>
        </div>
      </Card>

      {/* 4 Vivid Color-Coded Stat Tiles */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="rounded-2xl border border-amber-200 bg-amber-50/85 p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-amber-900">
              Por pagar
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
              <Receipt className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="font-display mt-2 text-base font-bold text-amber-950 sm:text-lg tabular-cop">
            {formatCop(guidance.mustPayPending)}
          </p>
          <p className="text-[11px] text-amber-700">Arriendo y recibos</p>
        </Card>

        <Card className="rounded-2xl border border-sky-200 bg-sky-50/85 p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-sky-900">
              Variables
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-sky-500 text-white shadow-xs">
              <Utensils className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="font-display mt-2 text-base font-bold text-sky-950 sm:text-lg tabular-cop">
            {formatCop(guidance.essentialsRemaining)}
          </p>
          <p className="text-[11px] text-sky-700">Almuerzos / diario</p>
        </Card>

        <Card className="rounded-2xl border border-emerald-200 bg-emerald-50/85 p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-emerald-900">
              Ahorro mes
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <ShieldCheck className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="font-display mt-2 text-base font-bold text-emerald-950 sm:text-lg tabular-cop">
            {formatCop(guidance.savingsProtected)}
          </p>
          <p className="text-[11px] text-emerald-700">Apartado este mes</p>
        </Card>

        <Card className="rounded-2xl border border-violet-200 bg-violet-50/85 p-3.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-violet-900">
              Ahorro total
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-violet-600 text-white shadow-xs">
              <PiggyBank className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="font-display mt-2 text-base font-bold text-violet-950 sm:text-lg tabular-cop">
            {formatCop(guidance.cumulativeSavings)}
          </p>
          <p className="text-[11px] text-violet-700">Acumulado histórico</p>
        </Card>
      </section>

      {guidance.savingsDeductedByOverspend > 0 && (
        <Alert status="warning" className="rounded-2xl">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>
              Superaste el tope de tus gastos diarios o libres. Se descontaron{' '}
              <strong className="tabular-cop">
                {formatCop(guidance.savingsDeductedByOverspend)}
              </strong>{' '}
              directamente de tu Ahorro este mes.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      {totals.unallocatedIncome !== 0 && (
        <Alert
          status={totals.isOverAllocated ? 'danger' : 'accent'}
          className="rounded-2xl"
        >
          <Alert.Indicator />
          <Alert.Content className="flex flex-row flex-wrap items-center justify-between gap-2">
            <Alert.Description>
              {totals.isOverAllocated
                ? `Asignaste ${formatCop(Math.abs(totals.unallocatedIncome))} más que tus ingresos.`
                : `Tienes ${formatCop(totals.unallocatedIncome)} sin repartir en sobres.`}
            </Alert.Description>
            <Button size="sm" variant="secondary" onPress={onGoToDistribute}>
              Ajustar
            </Button>
          </Alert.Content>
        </Alert>
      )}

      {actionAlert && (
        <Alert status={actionAlert.status} className="rounded-2xl">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{actionAlert.text}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      {/* Variable & Discretionary Buckets */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Gastos diarios y libres
            </h2>
            <p className="text-xs text-slate-500">
              Descuenta directo en cada sobre; si te pasas, se resta del ahorro
            </p>
          </div>
          <Button variant="ghost" size="sm" onPress={onGoToAllTransactions}>
            Historial
          </Button>
        </div>

        {variableBuckets.length === 0 ? (
          <Card className="wallet-card rounded-2xl p-6 text-center">
            <p className="text-xs text-slate-500">
              No tienes sobres variables o libres todavía. Agrégalos en{' '}
              <button
                type="button"
                onClick={onGoToDistribute}
                className="font-semibold text-emerald-700 underline"
              >
                Distribuir
              </button>
              .
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3.5">
            {variableBuckets.map((bucket) => {
              const meta = BUCKET_KIND_META[bucket.kind];
              const Icon = getBucketIcon(bucket.name, bucket.kind);
              const isOpen = activeBucketId === bucket.id;
              const isSaving = savingBucketId === bucket.id;
              const recentTxs = getBucketTransactions(bucket.id);
              const progressVal = Math.min(
                100,
                Math.max(0, bucket.progressPercent),
              );

              return (
                <Card
                  key={bucket.id}
                  className={`wallet-card rounded-2xl p-4 ${meta.accentBorderClass}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${meta.iconWrapClass}`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="font-display text-base font-bold text-slate-900">
                              {bucket.name}
                            </h3>
                            <Chip
                              color={meta.chipColor}
                              variant="soft"
                              size="sm"
                            >
                              <Chip.Label>{meta.shortLabel}</Chip.Label>
                            </Chip>
                          </div>
                          <p className="text-xs text-slate-500 tabular-cop">
                            Gastado {formatCop(bucket.spentAmount)} de{' '}
                            {formatCop(bucket.allocatedAmount)}
                          </p>
                        </div>
                      </div>

                      <div className="text-right tabular-cop">
                        <span className="block text-[11px] font-medium text-slate-500">
                          Te quedan
                        </span>
                        <strong
                          className={`font-display text-lg font-extrabold ${
                            bucket.isOverBudget
                              ? 'text-rose-600'
                              : 'text-slate-900'
                          }`}
                        >
                          {formatCop(bucket.remainingAmount)}
                        </strong>
                      </div>
                    </div>

                    {bucket.overspentAmount > 0 && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 tabular-cop">
                        Excedido por {formatCop(bucket.overspentAmount)} ·
                        Descontado de Ahorros
                      </div>
                    )}

                    <ProgressBar
                      aria-label={`Consumo de ${bucket.name}`}
                      value={progressVal}
                      color={bucket.isOverBudget ? 'danger' : meta.barColor}
                      size="md"
                    >
                      <ProgressBar.Track>
                        <ProgressBar.Fill />
                      </ProgressBar.Track>
                    </ProgressBar>

                    {isOpen ? (
                      <form
                        onSubmit={(e) => handleQuickFormSubmit(e, bucket)}
                        className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-700">
                            Descontar de {bucket.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveBucketId(null)}
                            aria-label="Cerrar formulario"
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_EXPENSE_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setQuickAmount(String(preset))}
                              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 tabular-cop hover:border-emerald-500 hover:text-emerald-700"
                            >
                              {formatCop(preset)}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            type="number"
                            required
                            min={1}
                            step={1}
                            aria-label={`Monto en ${bucket.name}`}
                            value={quickAmount}
                            onChange={(e) => setQuickAmount(e.target.value)}
                            placeholder="Monto COP (ej. 12000)"
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-900 tabular-cop focus:border-emerald-600 focus:outline-none"
                          />
                          <input
                            type="text"
                            aria-label={`Nota para ${bucket.name}`}
                            value={quickNote}
                            onChange={(e) => setQuickNote(e.target.value)}
                            placeholder="Nota (opcional)"
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                          />
                        </div>

                        <Button
                          type="submit"
                          variant="primary"
                          size="md"
                          fullWidth
                          isDisabled={isSaving}
                          className="font-semibold"
                        >
                          {isSaving ? 'Descontando...' : 'Descontar gasto'}
                        </Button>
                      </form>
                    ) : (
                      <Button
                        variant="secondary"
                        size="md"
                        fullWidth
                        onPress={() => openQuickForm(bucket)}
                        className="font-semibold"
                      >
                        <Plus className="h-4 w-4" />
                        Anotar gasto en {bucket.name}
                      </Button>
                    )}

                    {recentTxs.length > 0 && (
                      <div className="space-y-1.5 border-t border-slate-100 pt-2.5">
                        {recentTxs.map((tx) => (
                          <div
                            key={tx.id}
                            className="flex items-center justify-between gap-2 text-xs text-slate-600"
                          >
                            <span className="truncate">
                              {formatShortDate(tx.occurredAt)} ·{' '}
                              {tx.description}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="font-semibold text-slate-900 tabular-cop">
                                -{formatCop(tx.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDeleteTransaction(tx.id)
                                }
                                aria-label={`Eliminar ${tx.description}`}
                                className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Fixed Obligations & Savings */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Pagos fijos y ahorros
            </h2>
            <p className="text-xs text-slate-500">
              Confirma cuando pagues arriendo o recibos para descontarlos de tu
              cuenta
            </p>
          </div>
          <Button variant="ghost" size="sm" onPress={onGoToDistribute}>
            Editar
          </Button>
        </div>

        {fixedAndSavingsBuckets.length === 0 ? (
          <Card className="wallet-card rounded-2xl p-6 text-center">
            <p className="text-xs text-slate-500">
              No tienes pagos fijos ni ahorros configurados en este periodo.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {fixedAndSavingsBuckets.map((bucket) => {
              const meta = BUCKET_KIND_META[bucket.kind];
              const Icon = getBucketIcon(bucket.name, bucket.kind);
              const isSavings = bucket.kind === 'SAVINGS';
              const isPaid = !isSavings && bucket.remainingAmount <= 0;
              const isOpen = activeBucketId === bucket.id;
              const isSaving = savingBucketId === bucket.id;
              const recentTxs = getBucketTransactions(bucket.id);

              return (
                <Card
                  key={bucket.id}
                  className={`wallet-card rounded-2xl p-4 ${meta.accentBorderClass}`}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${meta.iconWrapClass}`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-sm font-bold text-slate-900">
                              {bucket.name}
                            </span>
                            {isSavings ? (
                              <Chip
                                color={
                                  bucket.overflowDeducted > 0
                                    ? 'warning'
                                    : 'success'
                                }
                                variant="soft"
                                size="sm"
                              >
                                <Lock className="h-3 w-3" />
                                <Chip.Label>
                                  {bucket.overflowDeducted > 0
                                    ? 'Afectado por exceso'
                                    : 'Protegido'}
                                </Chip.Label>
                              </Chip>
                            ) : isPaid ? (
                              <Chip color="success" variant="soft" size="sm">
                                <Check className="h-3 w-3" />
                                <Chip.Label>Pagado</Chip.Label>
                              </Chip>
                            ) : (
                              <Chip color="warning" variant="soft" size="sm">
                                <Chip.Label>
                                  Pendiente
                                  {bucket.dueDay ? ` · Día ${bucket.dueDay}` : ''}
                                </Chip.Label>
                              </Chip>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 tabular-cop">
                            {isSavings
                              ? `Disponible: ${formatCop(bucket.remainingAmount)} de ${formatCop(bucket.allocatedAmount)}${
                                  bucket.overflowDeducted > 0
                                    ? ` (-${formatCop(bucket.overflowDeducted)} por excesos)`
                                    : ''
                                }`
                              : isPaid
                                ? `Pagado: ${formatCop(bucket.spentAmount)} de ${formatCop(bucket.allocatedAmount)}`
                                : `Por pagar: ${formatCop(bucket.remainingAmount)}`}
                          </p>
                        </div>
                      </div>

                      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                        {!isSavings && !isPaid && (
                          <>
                            <Button
                              variant="primary"
                              size="sm"
                              isDisabled={isSaving}
                              onPress={() =>
                                void submitBucketExpense(
                                  bucket,
                                  bucket.remainingAmount,
                                  `Pago ${bucket.name}`,
                                )
                              }
                              className="flex-1 font-semibold sm:flex-initial"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {isSaving
                                ? 'Confirmando...'
                                : `Confirmar pago (${formatCop(bucket.remainingAmount)})`}
                            </Button>
                            <Button
                              variant="tertiary"
                              size="sm"
                              onPress={() =>
                                openQuickForm(bucket, bucket.remainingAmount)
                              }
                            >
                              Otro valor
                            </Button>
                          </>
                        )}

                        {(isSavings || isPaid) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onPress={() => openQuickForm(bucket)}
                          >
                            {isSavings ? 'Registrar retiro' : 'Agregar cargo'}
                          </Button>
                        )}
                      </div>
                    </div>

                    {isOpen && (
                      <form
                        onSubmit={(e) => handleQuickFormSubmit(e, bucket)}
                        className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 sm:flex-row sm:items-center"
                      >
                        <input
                          type="number"
                          required
                          min={1}
                          step={1}
                          value={quickAmount}
                          onChange={(e) => setQuickAmount(e.target.value)}
                          placeholder="Monto COP"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 tabular-cop sm:w-36"
                        />
                        <input
                          type="text"
                          value={quickNote}
                          onChange={(e) => setQuickNote(e.target.value)}
                          placeholder={
                            isSavings
                              ? 'Motivo del retiro'
                              : `Nota (ej. Pago ${bucket.name})`
                          }
                          className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        />
                        <div className="flex gap-2">
                          <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            isDisabled={isSaving}
                          >
                            Guardar
                          </Button>
                          <Button
                            type="button"
                            variant="tertiary"
                            size="sm"
                            onPress={() => setActiveBucketId(null)}
                          >
                            Cancelar
                          </Button>
                        </div>
                      </form>
                    )}

                    {recentTxs.length > 0 && (
                      <div className="space-y-1 border-t border-slate-100 pt-2">
                        {recentTxs.map((tx) => (
                          <div
                            key={tx.id}
                            className="flex items-center justify-between gap-2 text-xs text-slate-600"
                          >
                            <span>
                              {formatShortDate(tx.occurredAt)} ·{' '}
                              {tx.description}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-900 tabular-cop">
                                -{formatCop(tx.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDeleteTransaction(tx.id)
                                }
                                aria-label={`Eliminar ${tx.description}`}
                                className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Dynamic Analytics & Table */}
      <BudgetChartsSection summary={summary} />
    </div>
  );
}
