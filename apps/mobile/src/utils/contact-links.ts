import { formatMoneyTr } from '@kiracim/shared';
import { Alert, Linking, Platform } from 'react-native';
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
  alert?: (message: string) => void;
}

interface ClipboardNavigator {
  userAgent?: string;
  clipboard?: { writeText: (value: string) => Promise<void> };
}

interface CopyTextarea {
  value: string;
  setAttribute: (name: string, value: string) => void;
  style: { position?: string; left?: string; top?: string; opacity?: string };
  select: () => void;
}

interface CopyDocument {
  body?: {
    appendChild: (node: CopyTextarea) => void;
    removeChild: (node: CopyTextarea) => void;
  };
  createElement: (tag: string) => CopyTextarea;
  execCommand?: (command: string) => boolean;
}

function browserWindow(): BrowserOpenHost | undefined {
  return (globalThis as unknown as { window?: BrowserOpenHost }).window;
}

function browserNavigator(): ClipboardNavigator | undefined {
  return (globalThis as unknown as { navigator?: ClipboardNavigator }).navigator;
}

function browserDocument(): CopyDocument | undefined {
  return (globalThis as unknown as { document?: CopyDocument }).document;
}

function isDesktopWeb(): boolean {
  const ua = browserNavigator()?.userAgent ?? '';
  return !/Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

function copyWithExecCommand(text: string): boolean {
  const doc = browserDocument();
  if (!doc?.body || typeof doc.execCommand !== 'function') return false;
  try {
    const area = doc.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    area.style.opacity = '0';
    doc.body.appendChild(area);
    area.select();
    const ok = doc.execCommand('copy');
    doc.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

async function copyText(value: string): Promise<boolean> {
  const clipboard = browserNavigator()?.clipboard;
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(value);
      return true;
    } catch {
      /* execCommand yedeği */
    }
  }
  return copyWithExecCommand(value);
}

function warnUser(message: string): void {
  const host = browserWindow();
  if (typeof host?.alert === 'function') {
    host.alert(message);
    return;
  }
  Alert.alert('Kiracım', message);
}

function contactCopyValue(url: string): string {
  if (url.startsWith('tel:')) return url.slice(4);
  if (url.startsWith('sms:')) {
    const rest = url.slice(4);
    return rest.split(/[?&]/)[0] ?? rest;
  }
  return url;
}

async function copyAndWarn(value: string, copiedMessage: string, fallbackMessage: string): Promise<void> {
  const copied = await copyText(value);
  warnUser(copied ? `${copiedMessage} ${value}` : `${fallbackMessage} ${value}`);
}

export async function openExternalUrl(url: string): Promise<void> {
  if (Platform.OS === 'web') {
    const host = browserWindow();
    if (!host) throw new Error('Bağlantı açılamadı.');

    if (url.startsWith('tel:') || url.startsWith('sms:')) {
      if (isDesktopWeb()) {
        const value = contactCopyValue(url);
        await copyAndWarn(
          value,
          'Masaüstünde arama veya SMS açılamadı. Numara panoya kopyalandı:',
          'Masaüstünde arama veya SMS açılamadı. Numara:',
        );
        return;
      }
      if (host.location) {
        host.location.href = url;
        return;
      }
      throw new Error('Bağlantı açılamadı.');
    }

    if (url.startsWith('https://') || url.startsWith('http://')) {
      const opened = host.open?.(url, '_blank', 'noopener,noreferrer');
      if (opened) return;
      await copyAndWarn(
        url,
        'Açılır pencere engellendi. Bağlantı panoya kopyalandı:',
        'Açılır pencere engellendi. Bağlantıyı kopyalayın:',
      );
      return;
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
