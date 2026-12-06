import type { LucideIcon } from 'lucide-react';
import {
  Bus,
  Home,
  PiggyBank,
  Receipt,
  ShoppingBag,
  Sparkles,
  Utensils,
  Wallet,
  Zap,
} from 'lucide-react';
import type { BucketKind } from '../types/finance';

const copFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
});

export function formatCop(amount: number): string {
  return copFormatter.format(amount);
}

export function formatShortDate(isoDate: string): string {
  const date = new Date(isoDate);
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
  }).format(date);
}

export function getBucketIcon(name: string, kind: BucketKind): LucideIcon {
  const normalized = name.trim().toLowerCase();
  if (normalized.includes('arriendo') || normalized.includes('casa') || normalized.includes('renta')) {
    return Home;
  }
  if (normalized.includes('recibo') || normalized.includes('luz') || normalized.includes('agua') || normalized.includes('internet') || normalized.includes('servicio')) {
    return Zap;
  }
  if (normalized.includes('almuerzo') || normalized.includes('comida') || normalized.includes('mercado')) {
    return Utensils;
  }
  if (normalized.includes('transporte') || normalized.includes('bus') || normalized.includes('gasolina')) {
    return Bus;
  }
  if (kind === 'SAVINGS' || normalized.includes('ahorro')) {
    return PiggyBank;
  }
  if (kind === 'OBLIGATION') {
    return Receipt;
  }
  if (kind === 'DISCRETIONARY') {
    return ShoppingBag;
  }
  return Wallet;
}

export { Sparkles };

export const BUCKET_KIND_META: Record<
  BucketKind,
  {
    label: string;
    shortLabel: string;
    hint: string;
    chipColor: 'warning' | 'accent' | 'success' | 'default';
    barColor: 'warning' | 'accent' | 'success' | 'default';
    iconWrapClass: string;
    accentBorderClass: string;
    hex: string;
  }
> = {
  OBLIGATION: {
    label: 'Pago fijo',
    shortLabel: 'Fijo',
    hint: 'Arriendo, recibos de luz, agua, internet',
    chipColor: 'warning',
    barColor: 'warning',
    iconWrapClass: 'bg-amber-100 text-amber-700 ring-1 ring-amber-200',
    accentBorderClass: 'border-l-4 border-l-amber-500',
    hex: '#f59e0b',
  },
  ESSENTIAL: {
    label: 'Gasto necesario',
    shortLabel: 'Variable',
    hint: 'Almuerzos, transporte o mercado del día a día',
    chipColor: 'accent',
    barColor: 'accent',
    iconWrapClass: 'bg-sky-100 text-sky-700 ring-1 ring-sky-200',
    accentBorderClass: 'border-l-4 border-l-sky-500',
    hex: '#0ea5e9',
  },
  SAVINGS: {
    label: 'Ahorro apartado',
    shortLabel: 'Ahorro',
    hint: 'Reserva protegida que no debes tocar',
    chipColor: 'success',
    barColor: 'success',
    iconWrapClass: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200',
    accentBorderClass: 'border-l-4 border-l-emerald-500',
    hex: '#10b981',
  },
  DISCRETIONARY: {
    label: 'Gasto libre',
    shortLabel: 'Libre',
    hint: 'Ropa, salidas, libros, antojos personales',
    chipColor: 'default',
    barColor: 'default',
    iconWrapClass: 'bg-violet-100 text-violet-700 ring-1 ring-violet-200',
    accentBorderClass: 'border-l-4 border-l-violet-500',
    hex: '#8b5cf6',
  },
};
