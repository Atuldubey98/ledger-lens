import type { ValueFormat } from '../types/api';

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

export function formatCellValue(
  value: string | number | null | undefined,
  format: ValueFormat
): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }

  if (format === 'month' && typeof value === 'string') {
    const match = value.match(/^(\d{4})-(\d{2})$/);
    if (match) {
      const monthIndex = Number.parseInt(match[2], 10) - 1;
      const monthLabel = MONTH_NAMES[monthIndex];
      if (monthLabel) {
        return `${monthLabel} ${match[1]}`;
      }
    }
    return value;
  }

  if (typeof value === 'number' || (format !== 'text' && format !== 'date' && !Number.isNaN(Number(value)))) {
    const num = Number(value);
    if (!Number.isFinite(num)) {
      return String(value);
    }
    switch (format) {
      case 'currency':
        return new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: 'USD',
          maximumFractionDigits: Math.abs(num) >= 1000 ? 0 : 2
        }).format(num);
      case 'percent':
        return `${num.toFixed(1)}%`;
      case 'integer':
        return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(num));
      case 'decimal':
        return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(num);
      default:
        return String(value);
    }
  }

  return String(value);
}

export function formatAxisTick(value: string | number, format: ValueFormat): string {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return formatCellValue(value, format);
  }

  if (format === 'currency') {
    if (Math.abs(num) >= 1_000_000) {
      return `$${(num / 1_000_000).toFixed(1)}M`;
    }
    if (Math.abs(num) >= 1_000) {
      return `$${(num / 1_000).toFixed(0)}k`;
    }
    return `$${num}`;
  }

  if (format === 'percent') {
    return `${num}%`;
  }

  if (Math.abs(num) >= 1000) {
    return `${(num / 1000).toFixed(1)}k`;
  }

  return String(num);
}

export function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
