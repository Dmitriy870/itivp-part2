const integers = new Intl.NumberFormat('ru-RU');
const percentages = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 1 });

export function formatCount(value: number) {
  return integers.format(value);
}

export function formatShare(numerator: number, denominator: number) {
  return denominator ? percentages.format(numerator / denominator) : '—';
}
