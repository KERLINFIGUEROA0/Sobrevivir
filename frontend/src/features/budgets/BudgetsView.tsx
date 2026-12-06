import { useMemo, useState, type FormEvent } from 'react';
import { Alert, Button, Card, Chip, ProgressBar } from '@heroui/react';
import { CalendarRange, Plus, Trash2 } from 'lucide-react';
import { ApiError, apiFetch } from '../../shared/api/client';
import type { BucketKind, BudgetPeriod } from '../../shared/types/finance';
import { BUCKET_KIND_META, formatCop } from '../../shared/utils/cop';

interface AllocationDraft {
  key: string;
  name: string;
  kind: BucketKind;
  mode: 'COP' | 'PERCENT';
  value: string;
  dueDay: string;
}

const DEFAULT_ALLOCATIONS: AllocationDraft[] = [
  { key: '1', name: 'Arriendo', kind: 'OBLIGATION', mode: 'COP', value: '', dueDay: '5' },
  { key: '2', name: 'Recibos', kind: 'OBLIGATION', mode: 'COP', value: '', dueDay: '15' },
  { key: '3', name: 'Almuerzos', kind: 'ESSENTIAL', mode: 'COP', value: '', dueDay: '' },
  { key: '4', name: 'Ahorros', kind: 'SAVINGS', mode: 'PERCENT', value: '20', dueDay: '' },
  { key: '5', name: 'Libre', kind: 'DISCRETIONARY', mode: 'COP', value: '', dueDay: '' },
];

function getCurrentMonthRange() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const start = new Date(year, month, 1).toISOString().slice(0, 10);
  const end = new Date(year, month + 1, 0).toISOString().slice(0, 10);
  const label = new Intl.DateTimeFormat('es-CO', {
    month: 'long',
    year: 'numeric',
  }).format(now);
  return {
    start,
    end,
    name: label.charAt(0).toUpperCase() + label.slice(1),
  };
}

interface BudgetsViewProps {
  periods: BudgetPeriod[];
  activePeriod: BudgetPeriod | null;
  onRefreshData: () => Promise<void>;
}

export function BudgetsView({
  periods,
  activePeriod,
  onRefreshData,
}: BudgetsViewProps) {
  const defaults = useMemo(() => getCurrentMonthRange(), []);
  const [showNewPeriod, setShowNewPeriod] = useState(!activePeriod);
  const [periodName, setPeriodName] = useState(defaults.name);
  const [startDate, setStartDate] = useState(defaults.start);
  const [endDate, setEndDate] = useState(defaults.end);
  const [newBaseIncome, setNewBaseIncome] = useState('');
  const [carryOverBuckets, setCarryOverBuckets] = useState(true);

  const [salaryInput, setSalaryInput] = useState(() =>
    activePeriod ? String(activePeriod.baseIncome) : '',
  );
  const [rows, setRows] = useState<AllocationDraft[]>(() => {
    if (activePeriod?.buckets && activePeriod.buckets.length > 0) {
      return activePeriod.buckets.map((bucket) => ({
        key: bucket.id,
        name: bucket.name,
        kind: bucket.kind,
        mode: 'COP',
        value: String(bucket.allocatedAmount),
        dueDay: bucket.dueDay ? String(bucket.dueDay) : '',
      }));
    }
    return DEFAULT_ALLOCATIONS;
  });
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const numericSalary = Math.max(0, Number(salaryInput) || 0);

  const plannedTotal = useMemo(() => {
    return rows.reduce((acc, row) => {
      const val = Number(row.value) || 0;
      if (row.mode === 'PERCENT') {
        return acc + Math.round((numericSalary * val) / 100);
      }
      return acc + Math.round(val);
    }, 0);
  }, [rows, numericSalary]);

  const unallocated = numericSalary - plannedTotal;
  const allocatedPercent =
    numericSalary > 0
      ? Math.min(100, Math.round((plannedTotal / numericSalary) * 100))
      : 0;

  async function handleCreatePeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setSaving(true);

    try {
      await apiFetch<BudgetPeriod>('/budgets/periods', {
        method: 'POST',
        body: JSON.stringify({
          name: periodName,
          startDate,
          endDate,
          baseIncome: Math.max(0, Math.round(Number(newBaseIncome) || 0)),
          isActive: true,
          carryOverBuckets,
        }),
      });
      setShowNewPeriod(false);
      setNewBaseIncome('');
      await onRefreshData();
      setFeedback({
        type: 'success',
        text:
          periods.length > 0 && carryOverBuckets
            ? 'Nuevo pago creado y tus sobres anteriores se regeneraron en estado Pendiente.'
            : 'Periodo creado. Ahora reparte tu salario abajo.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Error creando el periodo',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleActivatePeriod(periodId: string) {
    setFeedback(null);
    try {
      await apiFetch(`/budgets/periods/${periodId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: true }),
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof ApiError ? err.message : 'No se pudo cambiar periodo',
      });
    }
  }

  async function handleDistribute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activePeriod) return;

    setFeedback(null);
    setSaving(true);

    try {
      const allocations = rows
        .filter((row) => row.name.trim().length > 0)
        .map((row) => {
          const parsedVal = Math.max(0, Number(row.value) || 0);
          const dueDayNum = Number(row.dueDay);
          return {
            name: row.name.trim(),
            kind: row.kind,
            ...(row.mode === 'PERCENT'
              ? { percentage: Math.min(100, parsedVal) }
              : { allocatedAmount: Math.round(parsedVal) }),
            ...(row.dueDay && dueDayNum >= 1 && dueDayNum <= 31
              ? { dueDay: Math.round(dueDayNum) }
              : {}),
          };
        });

      await apiFetch(`/budgets/periods/${activePeriod.id}/distribute`, {
        method: 'POST',
        body: JSON.stringify({
          baseIncome: Math.round(numericSalary),
          allocations,
        }),
      });

      await onRefreshData();
      setFeedback({
        type: 'success',
        text: 'Distribución guardada en tus sobres.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Error al distribuir',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveBucket(row: AllocationDraft) {
    if (activePeriod?.buckets?.some((b) => b.id === row.key)) {
      try {
        await apiFetch(`/budgets/buckets/${row.key}`, { method: 'DELETE' });
        await onRefreshData();
      } catch (err) {
        setFeedback({
          type: 'error',
          text:
            err instanceof ApiError ? err.message : 'No se pudo eliminar sobre',
        });
        return;
      }
    }
    setRows((prev) => prev.filter((item) => item.key !== row.key));
  }

  function updateRow(key: string, patch: Partial<AllocationDraft>) {
    setRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function addRow() {
    setRows((prev) => [
      ...prev,
      {
        key: `draft-${Date.now()}`,
        name: '',
        kind: 'ESSENTIAL',
        mode: 'COP',
        value: '',
        dueDay: '',
      },
    ]);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Presupuesto y distribución salarial
          </h2>
          <p className="text-xs text-slate-500">
            Define tu salario mensual o quincenal y repártelo en cada categoría
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => setShowNewPeriod((prev) => !prev)}
        >
          <Plus className="h-4 w-4" />
          Nuevo pago / mes
        </Button>
      </div>

      {periods.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {periods.map((period) => (
            <Button
              key={period.id}
              size="sm"
              variant={period.isActive ? 'primary' : 'tertiary'}
              onPress={() => void handleActivatePeriod(period.id)}
              className="shrink-0"
            >
              <CalendarRange className="h-3.5 w-3.5" />
              {period.name}
            </Button>
          ))}
        </div>
      )}

      {feedback && (
        <Alert
          status={feedback.type === 'success' ? 'success' : 'danger'}
          className="rounded-xl"
        >
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{feedback.text}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      {showNewPeriod && (
        <Card className="ledger-card rounded-2xl p-5">
          <Card.Header className="px-0 pt-0 pb-3">
            <Card.Title className="font-display text-sm font-bold text-slate-900">
              Nuevo mes o quincena
            </Card.Title>
            <Card.Description className="text-xs text-slate-500">
              Ingresa el nombre del periodo, rango de fechas y salario base
            </Card.Description>
          </Card.Header>
          <Card.Content className="p-0">
            <form onSubmit={handleCreatePeriod} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    Nombre del periodo
                  </span>
                  <input
                    id="period-name"
                    name="periodName"
                    type="text"
                    required
                    value={periodName}
                    onChange={(e) => setPeriodName(e.target.value)}
                    placeholder="Ej. Diciembre 2026"
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    Salario o monto base (COP)
                  </span>
                  <input
                    id="period-income"
                    name="newBaseIncome"
                    type="number"
                    required
                    min={0}
                    step={1}
                    value={newBaseIncome}
                    onChange={(e) => setNewBaseIncome(e.target.value)}
                    placeholder="Ej. 3500000"
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 tabular-cop focus:border-teal-700 focus:outline-none"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    Desde
                  </span>
                  <input
                    id="period-start"
                    name="startDate"
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </label>
                <label className="space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    Hasta
                  </span>
                  <input
                    id="period-end"
                    name="endDate"
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </label>
              </div>
              {periods.length > 0 && (
                <label className="flex items-start gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={carryOverBuckets}
                    onChange={(e) => setCarryOverBuckets(e.target.checked)}
                    className="mt-0.5 rounded border-stone-300 text-teal-700"
                  />
                  <span>
                    <strong>Copiar sobres del pago anterior</strong> (Arriendo,
                    Recibos, Almuerzos, Ahorros, Libre) reiniciados en estado{' '}
                    <strong>Pendiente</strong> para este nuevo salario.
                  </span>
                </label>
              )}
              <Button
                type="submit"
                variant="primary"
                fullWidth
                isDisabled={saving}
                className="font-semibold"
              >
                {saving ? 'Creando...' : 'Crear periodo activo'}
              </Button>
            </form>
          </Card.Content>
        </Card>
      )}

      {activePeriod && (
        <form onSubmit={handleDistribute} className="space-y-4">
          <Card className="ledger-card rounded-2xl p-5">
            <Card.Content className="space-y-3 p-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="distribute-salary"
                  className="text-xs font-medium text-slate-700"
                >
                  Salario a repartir en{' '}
                  <strong className="text-slate-900">
                    {activePeriod.name}
                  </strong>{' '}
                  (COP)
                </label>
                <Chip
                  color={
                    unallocated < 0
                      ? 'danger'
                      : unallocated === 0
                        ? 'success'
                        : 'accent'
                  }
                  variant="soft"
                  size="sm"
                >
                  <Chip.Label className="tabular-cop">
                    {unallocated < 0
                      ? `Excedido por ${formatCop(Math.abs(unallocated))}`
                      : unallocated === 0
                        ? '100% distribuido'
                        : `Sin asignar: ${formatCop(unallocated)}`}
                  </Chip.Label>
                </Chip>
              </div>

              <input
                id="distribute-salary"
                name="salaryInput"
                type="number"
                min={0}
                step={1}
                required
                value={salaryInput}
                onChange={(e) => setSalaryInput(e.target.value)}
                className="font-display w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-2xl font-bold text-slate-900 tabular-cop focus:border-teal-700 focus:outline-none"
              />

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-slate-600 tabular-cop">
                  <span>
                    Total repartido:{' '}
                    <strong className="text-slate-900">
                      {formatCop(plannedTotal)}
                    </strong>
                  </span>
                  <span>{allocatedPercent}%</span>
                </div>
                <ProgressBar
                  aria-label="Porcentaje distribuido"
                  value={allocatedPercent}
                  color={unallocated < 0 ? 'danger' : 'success'}
                  size="sm"
                >
                  <ProgressBar.Track>
                    <ProgressBar.Fill />
                  </ProgressBar.Track>
                </ProgressBar>
              </div>
            </Card.Content>
          </Card>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {rows.map((row) => (
              <Card key={row.key} className="ledger-card rounded-2xl p-4">
                <Card.Content className="space-y-3 p-0">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      required
                      aria-label="Nombre del sobre"
                      value={row.name}
                      onChange={(e) =>
                        updateRow(row.key, { name: e.target.value })
                      }
                      placeholder="Nombre (ej. Almuerzos)"
                      className="flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                    <Button
                      type="button"
                      variant="danger-soft"
                      size="sm"
                      isIconOnly
                      aria-label="Eliminar sobre"
                      onPress={() => void handleRemoveBucket(row)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-12 gap-2">
                    <select
                      aria-label="Categoría del sobre"
                      value={row.kind}
                      onChange={(e) =>
                        updateRow(row.key, {
                          kind: e.target.value as BucketKind,
                        })
                      }
                      className="col-span-5 rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
                    >
                      {(Object.keys(BUCKET_KIND_META) as BucketKind[]).map(
                        (kind) => (
                          <option key={kind} value={kind}>
                            {BUCKET_KIND_META[kind].label}
                          </option>
                        ),
                      )}
                    </select>

                    <select
                      aria-label="Modo de asignación"
                      value={row.mode}
                      onChange={(e) =>
                        updateRow(row.key, {
                          mode: e.target.value as 'COP' | 'PERCENT',
                        })
                      }
                      className="col-span-2 rounded-xl border border-stone-300 bg-white px-2 py-2 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
                    >
                      <option value="COP">$</option>
                      <option value="PERCENT">%</option>
                    </select>

                    <input
                      type="number"
                      aria-label="Valor asignado"
                      min={0}
                      max={row.mode === 'PERCENT' ? 100 : undefined}
                      step={row.mode === 'PERCENT' ? 0.5 : 1}
                      value={row.value}
                      onChange={(e) =>
                        updateRow(row.key, { value: e.target.value })
                      }
                      placeholder={row.mode === 'PERCENT' ? '20' : '400000'}
                      className="col-span-5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-cop focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  {row.kind === 'OBLIGATION' && (
                    <label className="flex items-center justify-between gap-2 text-xs text-slate-600">
                      <span>Día límite de pago (opcional):</span>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={row.dueDay}
                        onChange={(e) =>
                          updateRow(row.key, { dueDay: e.target.value })
                        }
                        placeholder="1 - 31"
                        className="w-20 rounded-xl border border-stone-300 bg-white px-2.5 py-1 text-xs text-slate-900 tabular-cop focus:border-teal-700 focus:outline-none"
                      />
                    </label>
                  )}
                </Card.Content>
              </Card>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="secondary"
              fullWidth
              onPress={addRow}
            >
              <Plus className="h-4 w-4" />
              Agregar sobre
            </Button>
            <Button
              type="submit"
              variant="primary"
              fullWidth
              isDisabled={saving}
              className="font-semibold"
            >
              {saving ? 'Guardando...' : 'Guardar distribución'}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
