import { useCallback, useEffect, useState } from 'react';
import { Avatar, Button, Chip, Tabs } from '@heroui/react';
import {
  LayoutDashboard,
  LogOut,
  PieChart,
  ReceiptText,
} from 'lucide-react';
import { AuthProvider } from './features/auth/AuthContext';
import { useAuth } from './features/auth/auth-context';
import { AuthScreen } from './features/auth/AuthScreen';
import { BudgetsView } from './features/budgets/BudgetsView';
import { DashboardView } from './features/dashboard/DashboardView';
import { TransactionsView } from './features/transactions/TransactionsView';
import { ApiError, apiFetch } from './shared/api/client';
import type {
  BudgetPeriod,
  DashboardSummary,
  TransactionItem,
} from './shared/types/finance';

type Tab = 'dashboard' | 'transactions' | 'budgets';

async function fetchUserFinanceData() {
  const periodList = await apiFetch<BudgetPeriod[]>('/budgets/periods');
  const currentActive =
    periodList.find((p) => p.isActive) ?? periodList[0] ?? null;

  if (!currentActive) {
    return { periodList, dash: null, txList: [] as TransactionItem[] };
  }

  const [dash, txList] = await Promise.all([
    apiFetch<DashboardSummary>(`/dashboard?periodId=${currentActive.id}`),
    apiFetch<TransactionItem[]>(`/transactions?periodId=${currentActive.id}`),
  ]);
  return { periodList, dash, txList };
}

function AuthenticatedApp() {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState<Tab>('dashboard');
  const [periods, setPeriods] = useState<BudgetPeriod[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [loading, setLoading] = useState(true);

  const activePeriod = periods.find((p) => p.isActive) ?? periods[0] ?? null;

  const refreshData = useCallback(async () => {
    setLoading(true);
    try {
      const { periodList, dash, txList } = await fetchUserFinanceData();
      setPeriods(periodList);
      setSummary(dash);
      setTransactions(txList);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setSummary(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetchUserFinanceData()
      .then(({ periodList, dash, txList }) => {
        if (cancelled) return;
        setPeriods(periodList);
        setSummary(dash);
        setTransactions(txList);
      })
      .catch((err) => {
        if (!cancelled && err instanceof ApiError && err.status === 404) {
          setSummary(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const bucketsKey = activePeriod
    ? `${activePeriod.id}:${activePeriod.baseIncome}:${activePeriod.buckets?.length ?? 0}`
    : 'no-period';

  const initials =
    user?.name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'U';

  return (
    <div className="min-h-dvh pb-24 md:pb-12">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-base font-bold tracking-tight text-slate-900">
              SiSobrevivire
            </h1>
            {activePeriod && (
              <Chip color="default" variant="soft" size="sm">
                <Chip.Label>{activePeriod.name}</Chip.Label>
              </Chip>
            )}
          </div>

          <div className="hidden md:block">
            <Tabs
              selectedKey={tab}
              onSelectionChange={(key) => setTab(key as Tab)}
              variant="secondary"
            >
              <Tabs.ListContainer className="rounded-xl bg-stone-100 p-1">
                <Tabs.List aria-label="Navegación principal">
                  <Tabs.Tab
                    id="dashboard"
                    className="gap-1.5 text-xs font-medium text-slate-700"
                  >
                    <LayoutDashboard className="h-3.5 w-3.5" />
                    Resumen
                    <Tabs.Indicator />
                  </Tabs.Tab>
                  <Tabs.Tab
                    id="transactions"
                    className="gap-1.5 text-xs font-medium text-slate-700"
                  >
                    <ReceiptText className="h-3.5 w-3.5" />
                    Movimientos
                    <Tabs.Indicator />
                  </Tabs.Tab>
                  <Tabs.Tab
                    id="budgets"
                    className="gap-1.5 text-xs font-medium text-slate-700"
                  >
                    <PieChart className="h-3.5 w-3.5" />
                    Distribuir
                    <Tabs.Indicator />
                  </Tabs.Tab>
                </Tabs.List>
              </Tabs.ListContainer>
            </Tabs>
          </div>

          <div className="flex items-center gap-2">
            <Avatar size="sm" color="default" className="hidden sm:flex">
              <Avatar.Fallback>{initials}</Avatar.Fallback>
            </Avatar>
            <Button
              variant="tertiary"
              size="sm"
              onPress={() => void logout()}
            >
              <LogOut className="h-3.5 w-3.5" />
              Salir
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-6">
        {tab === 'dashboard' && (
          <DashboardView
            summary={summary}
            transactions={transactions}
            loading={loading}
            onRefreshData={refreshData}
            onGoToDistribute={() => setTab('budgets')}
            onGoToAllTransactions={() => setTab('transactions')}
          />
        )}

        {tab === 'transactions' && (
          <TransactionsView
            activePeriod={activePeriod}
            transactions={transactions}
            onRefreshData={refreshData}
            onGoToDistribute={() => setTab('budgets')}
          />
        )}

        {tab === 'budgets' && (
          <BudgetsView
            key={bucketsKey}
            periods={periods}
            activePeriod={activePeriod}
            onRefreshData={refreshData}
          />
        )}
      </main>

      <nav className="fixed bottom-0 inset-x-0 z-30 border-t border-stone-200 bg-white/95 backdrop-blur md:hidden">
        <div className="mx-auto grid max-w-md grid-cols-3">
          <button
            type="button"
            onClick={() => setTab('dashboard')}
            className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition ${
              tab === 'dashboard'
                ? 'text-teal-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <LayoutDashboard className="h-4 w-4" />
            Resumen
          </button>
          <button
            type="button"
            onClick={() => setTab('transactions')}
            className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition ${
              tab === 'transactions'
                ? 'text-teal-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <ReceiptText className="h-4 w-4" />
            Movimientos
          </button>
          <button
            type="button"
            onClick={() => setTab('budgets')}
            className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition ${
              tab === 'budgets'
                ? 'text-teal-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <PieChart className="h-4 w-4" />
            Distribuir
          </button>
        </div>
      </nav>
    </div>
  );
}

function RootGate() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-dvh flex items-center justify-center text-sm text-slate-500">
        Cargando sesión...
      </div>
    );
  }

  return user ? <AuthenticatedApp /> : <AuthScreen />;
}

export default function App() {
  return (
    <AuthProvider>
      <RootGate />
    </AuthProvider>
  );
}
