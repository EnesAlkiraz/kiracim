import { formatMoneyTr } from '@kiracim/shared';
import { Linking, Platform } from 'react-native';
import { formatDateTr } from './format-date';

export function digitsPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) return `90${digits.slice(1)}`;
  if (digits.length === 10) return `90${digits}`;
  return digits;
}

export function telHref(phone: string): string {
  const digits = digitsPhone(phone);
  return digits ? `tel:+${digits}` : `tel:${phone.trim()}`;
}

export function smsHref(phone: string, body: string): string {
  const digits = digitsPhone(phone);
  const target = digits ? `+${digits}` : phone.trim();
  const encoded = encodeURIComponent(body);
  const sep = Platform.OS === 'ios' ? '&' : '?';
  return `sms:${target}${sep}body=${encoded}`;
}

export function whatsappHref(phone: string, body: string): string {
  const digits = digitsPhone(phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(body)}`;
}

export function buildRentReminderMessage(input: {
  tenantName: string;
  propertyName: string;
  monthLabel: string;
  amountMinor: number;
  dueDate: string;
}): string {
  const amount = formatMoneyTr(input.amountMinor, 'TRY');
  const due = formatDateTr(input.dueDate);
  return `Sayın ${input.tenantName}, ${input.propertyName} için ${input.monthLabel} ayı ${amount} kira ödemenizin vadesi ${due} tarihindedir. Bilginize sunarız.`;
}

interface BrowserOpenHost {
  open?: (url: string, target: string, features?: string) => unknown;
  location?: { href: string };
}

function browserWindow(): BrowserOpenHost | undefined {
  return (globalThis as unknown as { window?: BrowserOpenHost }).window;
}

export async function openExternalUrl(url: string): Promise<void> {
  if (Platform.OS === 'web') {
    const host = browserWindow();
    if (!host) throw new Error('Bağlantı açılamadı.');
    if (url.startsWith('https://') || url.startsWith('http://')) {
      const opened = host.open?.(url, '_blank', 'noopener,noreferrer');
      if (opened) return;
    }
    if (host.location) {
      host.location.href = url;
      return;
    }
    throw new Error('Bağlantı açılamadı.');
  }
  const canOpen = await Linking.canOpenURL(url).catch(() => true);
  if (!canOpen) {
    await Linking.openURL(url);
    return;
  }
  await Linking.openURL(url);
}
