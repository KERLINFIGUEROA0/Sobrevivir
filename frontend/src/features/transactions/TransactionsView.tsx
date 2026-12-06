import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Chip, Tabs } from '@heroui/react';
import { ArrowDownLeft, ArrowUpRight, Trash2 } from 'lucide-react';
import { ApiError, apiFetch } from '../../shared/api/client';
import type {
  BudgetPeriod,
  TransactionCreateResponse,
  TransactionItem,
  TransactionType,
} from '../../shared/types/finance';
import {
  BUCKET_KIND_META,
  formatCop,
  formatShortDate,
} from '../../shared/utils/cop';

interface TransactionsViewProps {
  activePeriod: BudgetPeriod | null;
  transactions: TransactionItem[];
  onRefreshData: () => Promise<void>;
  onGoToDistribute: () => void;
}

export function TransactionsView({
  activePeriod,
  transactions,
  onRefreshData,
  onGoToDistribute,
}: TransactionsViewProps) {
  const buckets = activePeriod?.buckets ?? [];
  const [type, setType] = useState<TransactionType>('EXPENSE');
  const [bucketId, setBucketId] = useState<string>(buckets[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [filter, setFilter] = useState<'ALL' | TransactionType>('ALL');
  const [submitting, setSubmitting] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!activePeriod) {
    return (
      <Card className="ledger-card rounded-2xl p-6 text-center">
        <Card.Content className="space-y-4 p-0">
          <p className="text-sm text-slate-600">
            Primero crea un periodo y distribuye tu salario para registrar
            movimientos.
          </p>
          <Button variant="primary" onPress={onGoToDistribute}>
            Ir a Distribuir
          </Button>
        </Card.Content>
      </Card>
    );
  }

  const effectiveBucketId =
    type === 'EXPENSE'
      ? bucketId && buckets.some((b) => b.id === bucketId)
        ? bucketId
        : (buckets[0]?.id ?? '')
      : '';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activePeriod) return;

    setError(null);
    setWarning(null);
    setSubmitting(true);

    try {
      const result = await apiFetch<TransactionCreateResponse>('/transactions', {
        method: 'POST',
        body: JSON.stringify({
          periodId: activePeriod.id,
          ...(type === 'EXPENSE' && effectiveBucketId
            ? { bucketId: effectiveBucketId }
            : {}),
          type,
          amount: Math.round(Number(amount)),
          description,
        }),
      });

      if (result.alerts.warning) {
        setWarning(result.alerts.warning);
      }

      setAmount('');
      setDescription('');
      await onRefreshData();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo guardar el movimiento',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/transactions/${id}`, { method: 'DELETE' });
      await onRefreshData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo eliminar');
    }
  }

  const visibleTransactions = transactions.filter((tx) =>
    filter === 'ALL' ? true : tx.type === filter,
  );

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <Card className="ledger-card h-fit rounded-2xl p-5 lg:col-span-5">
        <Card.Header className="px-0 pt-0 pb-3">
          <Tabs
            selectedKey={type}
            onSelectionChange={(key) => setType(key as TransactionType)}
            variant="secondary"
            className="w-full"
          >
            <Tabs.ListContainer className="w-full rounded-xl bg-stone-100 p-1">
              <Tabs.List
                aria-label="Tipo de movimiento"
                className="grid w-full grid-cols-2"
              >
                <Tabs.Tab
                  id="EXPENSE"
                  className="w-full justify-center text-xs font-semibold text-slate-700"
                >
                  Registrar gasto
                  <Tabs.Indicator />
                </Tabs.Tab>
                <Tabs.Tab
                  id="INCOME"
                  className="w-full justify-center text-xs font-semibold text-slate-700"
                >
                  Ingreso extra
                  <Tabs.Indicator />
                </Tabs.Tab>
              </Tabs.List>
            </Tabs.ListContainer>
          </Tabs>
        </Card.Header>

        <Card.Content className="p-0">
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700">
                Monto (COP)
              </span>
              <input
                id="tx-amount"
                name="amount"
                type="number"
                required
                min={1}
                step={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Ej. 12000"
                className="font-display w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-lg font-bold text-slate-900 tabular-cop focus:border-teal-700 focus:outline-none"
              />
            </label>

            {type === 'EXPENSE' && (
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  Sobre
                </span>
                <select
                  id="tx-bucket"
                  name="bucketId"
                  value={effectiveBucketId}
                  onChange={(e) => setBucketId(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  {buckets.length === 0 ? (
                    <option value="">Sin sobre</option>
                  ) : (
                    buckets.map((bucket) => (
                      <option key={bucket.id} value={bucket.id}>
                        {bucket.name} ({BUCKET_KIND_META[bucket.kind].label})
                      </option>
                    ))
                  )}
                </select>
              </label>
            )}

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700">
                Descripción
              </span>
              <input
                id="tx-description"
                name="description"
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  type === 'EXPENSE'
                    ? 'Ej. Almuerzo del martes, café'
                    : 'Ej. Prima, trabajo adicional'
                }
                className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </label>

            {warning && (
              <Alert status="warning" className="rounded-xl">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Description>{warning}</Alert.Description>
                </Alert.Content>
              </Alert>
            )}

            {error && (
              <Alert status="danger" className="rounded-xl">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Description>{error}</Alert.Description>
                </Alert.Content>
              </Alert>
            )}

            <Button
              type="submit"
              variant="primary"
              fullWidth
              isDisabled={submitting}
              className="font-semibold"
            >
              {submitting
                ? 'Guardando...'
                : type === 'EXPENSE'
                  ? 'Guardar gasto'
                  : 'Guardar ingreso'}
            </Button>
          </form>
        </Card.Content>
      </Card>

      <section className="space-y-3 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900">
              Historial de movimientos
            </h3>
            <p className="text-xs text-slate-500">
              Periodo {activePeriod.name}
            </p>
          </div>

          <Tabs
            selectedKey={filter}
            onSelectionChange={(key) =>
              setFilter(key as 'ALL' | TransactionType)
            }
            variant="secondary"
          >
            <Tabs.ListContainer className="rounded-xl bg-stone-200/70 p-1">
              <Tabs.List aria-label="Filtrar movimientos">
                <Tabs.Tab id="ALL" className="px-2.5 text-xs text-slate-700">
                  Todos
                  <Tabs.Indicator />
                </Tabs.Tab>
                <Tabs.Tab id="EXPENSE" className="px-2.5 text-xs text-slate-700">
                  Gastos
                  <Tabs.Indicator />
                </Tabs.Tab>
                <Tabs.Tab id="INCOME" className="px-2.5 text-xs text-slate-700">
                  Ingresos
                  <Tabs.Indicator />
                </Tabs.Tab>
              </Tabs.List>
            </Tabs.ListContainer>
          </Tabs>
        </div>

        {visibleTransactions.length === 0 ? (
          <Card className="ledger-card rounded-2xl p-8 text-center">
            <p className="text-xs text-slate-500">
              No hay movimientos registrados todavía.
            </p>
          </Card>
        ) : (
          <Card className="ledger-card divide-y divide-stone-200 rounded-2xl p-0 overflow-hidden">
            {visibleTransactions.map((tx) => {
              const isIncome = tx.type === 'INCOME';
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isIncome
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-stone-100 text-slate-600'
                      }`}
                    >
                      {isIncome ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {tx.description}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span>{formatShortDate(tx.occurredAt)}</span>
                        {tx.bucket && (
                          <Chip
                            color={BUCKET_KIND_META[tx.bucket.kind].chipColor}
                            variant="soft"
                            size="sm"
                          >
                            <Chip.Label>{tx.bucket.name}</Chip.Label>
                          </Chip>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`font-display text-sm font-bold tabular-cop ${
                        isIncome ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {isIncome ? '+' : '-'}
                      {formatCop(tx.amount)}
                    </span>
                    <Button
                      type="button"
                      variant="danger-soft"
                      size="sm"
                      isIconOnly
                      aria-label="Eliminar movimiento"
                      onPress={() => void handleDelete(tx.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </Card>
        )}
      </section>
    </div>
  );
}
