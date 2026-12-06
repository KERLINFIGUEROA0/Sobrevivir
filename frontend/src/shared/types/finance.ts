export type BucketKind =
  | 'OBLIGATION'
  | 'ESSENTIAL'
  | 'SAVINGS'
  | 'DISCRETIONARY';

export type TransactionType = 'INCOME' | 'EXPENSE';

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthResponse {
  user: User;
  tokens: AuthTokens;
}

export interface BudgetBucket {
  id: string;
  periodId: string;
  name: string;
  kind: BucketKind;
  allocatedAmount: number;
  dueDay: number | null;
}

export interface BudgetPeriod {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  baseIncome: number;
  isActive: boolean;
  buckets?: BudgetBucket[];
}

export interface BucketSummary {
  id: string;
  name: string;
  kind: BucketKind;
  dueDay: number | null;
  allocatedAmount: number;
  spentAmount: number;
  overflowDeducted: number;
  overspentAmount: number;
  remainingAmount: number;
  isOverBudget: boolean;
  progressPercent: number;
}

export interface DashboardSummary {
  period: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    baseIncome: number;
    isActive: boolean;
  };
  totals: {
    baseIncome: number;
    extraIncome: number;
    totalIncome: number;
    totalAllocated: number;
    unallocatedIncome: number;
    isOverAllocated: boolean;
    totalSpent: number;
    cashRemaining: number;
  };
  guidance: {
    mustPayPending: number;
    essentialsRemaining: number;
    savingsProtected: number;
    savingsDeductedByOverspend: number;
    cumulativeSavings: number;
    doNotTouchTotal: number;
    safeToSpend: number;
    canSpendNow: number;
    deficit: number;
  };
  buckets: BucketSummary[];
}

export interface TransactionItem {
  id: string;
  periodId: string;
  bucketId: string | null;
  type: TransactionType;
  amount: number;
  description: string;
  occurredAt: string;
  createdAt: string;
  bucket: {
    id: string;
    name: string;
    kind: BucketKind;
  } | null;
}

export interface TransactionCreateResponse {
  transaction: TransactionItem;
  alerts: {
    touchesSavings: boolean;
    exceedsBucketAllocation: boolean;
    warning: string | null;
  };
}
