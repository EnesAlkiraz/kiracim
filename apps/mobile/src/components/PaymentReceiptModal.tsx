import type React from 'react';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatMoneyTr } from '@kiracim/shared';
import type { CurrencyCode } from '@kiracim/shared';
import { FormSheet } from './FormSheet';
import { tr } from '../locales/tr';
import { ApiClientError, getPaymentReceipt, type PaymentReceipt } from '../services/api-client';
import { useColors } from '../theme/useColors';
import { radius, space, typography } from '../theme/tokens';
import { formatDateTr } from '../utils/format-date';
import { copyTextToClipboard, printHtmlDocument, sharePlainText } from '../utils/share-copy';

function statusLabel(status: PaymentReceipt['paymentStatus']): string {
  return status === 'paid' ? tr.portfolio.paid : tr.portfolio.partialPaid;
}

function receiptPlainText(receipt: PaymentReceipt): string {
  const currency = receipt.currency as CurrencyCode;
  return [
    'KİRACIM — Dijital Tahsilat Makbuzu',
    `${tr.portfolio.receiptNo}: ${receipt.receiptNo}`,
    `${tr.portfolio.receiptDate}: ${formatDateTr(receipt.date)}`,
    `${tr.portfolio.receiptProperty}: ${receipt.propertyName}`,
    `${tr.portfolio.receiptAddress}: ${receipt.propertyAddress}`,
    `${tr.portfolio.receiptTenant}: ${receipt.tenantName}`,
    `${tr.portfolio.receiptMonth}: ${receipt.monthLabel}`,
    `${tr.portfolio.receiptPaid}: ${formatMoneyTr(receipt.paidAmountMinor, currency)}`,
    `${tr.portfolio.receiptRemaining}: ${formatMoneyTr(receipt.remainingAmountMinor, currency)}`,
    `${tr.portfolio.receiptStatus}: ${statusLabel(receipt.paymentStatus)}`,
  ].join('\n');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function receiptHtml(receipt: PaymentReceipt): string {
  const currency = receipt.currency as CurrencyCode;
  const rows: [string, string][] = [
    [tr.portfolio.receiptNo, receipt.receiptNo],
    [tr.portfolio.receiptDate, formatDateTr(receipt.date)],
    [tr.portfolio.receiptProperty, receipt.propertyName],
    [tr.portfolio.receiptAddress, receipt.propertyAddress],
    [tr.portfolio.receiptTenant, receipt.tenantName],
    [tr.portfolio.receiptMonth, receipt.monthLabel],
    [tr.portfolio.receiptPaid, formatMoneyTr(receipt.paidAmountMinor, currency)],
    [tr.portfolio.receiptRemaining, formatMoneyTr(receipt.remainingAmountMinor, currency)],
    [tr.portfolio.receiptStatus, statusLabel(receipt.paymentStatus)],
  ];
  const body = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:8px 0;color:#64748B;width:38%">${escapeHtml(label)}</td><td style="padding:8px 0;color:#0F172A;font-weight:600">${escapeHtml(value)}</td></tr>`,
    )
    .join('');
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${escapeHtml(tr.portfolio.receiptTitle)}</title></head><body style="font-family:Arial,sans-serif;background:#F4F7FB;margin:0;padding:32px"><div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #E5ECF5;border-radius:16px;padding:28px"><p style="margin:0 0 4px;color:#1D6BFF;font-size:13px;letter-spacing:.08em">KİRACIM</p><h1 style="margin:0 0 20px;font-size:22px;color:#0F172A">${escapeHtml(tr.portfolio.receiptTitle)}</h1><table style="width:100%;border-collapse:collapse">${body}</table><p style="margin:24px 0 0;color:#94A3B8;font-size:12px">Bu makbuz yerel kayıtlardan üretilmiştir.</p></div></body></html>`;
}

export function PaymentReceiptModal(props: {
  periodId: string | null;
  onClose: () => void;
}): React.JSX.Element {
  const colors = useColors();
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [infoText, setInfoText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!props.periodId) {
      setReceipt(null);
      setErrorText(null);
      setInfoText(null);
      return;
    }
    setErrorText(null);
    setInfoText(null);
    void getPaymentReceipt(props.periodId)
      .then(setReceipt)
      .catch((err: unknown) => {
        setReceipt(null);
        setErrorText(err instanceof ApiClientError ? err.message : tr.portfolio.receiptLoadError);
      });
  }, [props.periodId]);

  async function handleCopy(): Promise<void> {
    if (!receipt || busy) return;
    setBusy(true);
    try {
      const ok = await copyTextToClipboard(receiptPlainText(receipt));
      setInfoText(ok ? tr.portfolio.receiptCopied : tr.portfolio.receiptShareFallback);
    } finally {
      setBusy(false);
    }
  }

  async function handleShare(): Promise<void> {
    if (!receipt || busy) return;
    setBusy(true);
    try {
      const text = receiptPlainText(receipt);
      const shared = await sharePlainText(tr.portfolio.receiptTitle, text);
      if (shared) {
        setInfoText(tr.portfolio.receiptShared);
        return;
      }
      const copied = await copyTextToClipboard(text);
      setInfoText(copied ? tr.portfolio.receiptShareFallback : tr.portfolio.receiptLoadError);
    } finally {
      setBusy(false);
    }
  }

  async function handlePrint(): Promise<void> {
    if (!receipt || busy) return;
    setBusy(true);
    try {
      const printed = printHtmlDocument(receiptHtml(receipt));
      if (printed) {
        setInfoText(tr.portfolio.receiptPrint);
        return;
      }
      const text = receiptPlainText(receipt);
      const shared = await sharePlainText(tr.portfolio.receiptTitle, text);
      setInfoText(shared ? tr.portfolio.receiptShared : tr.portfolio.receiptPrintFailed);
    } finally {
      setBusy(false);
    }
  }

  const currency = (receipt?.currency ?? 'TRY') as CurrencyCode;

  return (
    <FormSheet
      visible={Boolean(props.periodId)}
      title={tr.portfolio.receiptTitle}
      onClose={props.onClose}
    >
      {errorText ? (
        <Text style={[typography.caption, { color: colors.statusDangerFg }]}>{errorText}</Text>
      ) : null}
      {receipt ? (
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSubtle, borderColor: colors.borderDefault },
          ]}
        >
          <Text style={[typography.caption, { color: colors.accentPrimary }]}>KİRACIM</Text>
          <Text style={[typography.titleMd, { color: colors.textPrimary }]}>
            {tr.portfolio.receiptTitle}
          </Text>
          <ReceiptRow label={tr.portfolio.receiptNo} value={receipt.receiptNo} />
          <ReceiptRow label={tr.portfolio.receiptDate} value={formatDateTr(receipt.date)} />
          <ReceiptRow label={tr.portfolio.receiptProperty} value={receipt.propertyName} />
          <ReceiptRow label={tr.portfolio.receiptAddress} value={receipt.propertyAddress} />
          <ReceiptRow label={tr.portfolio.receiptTenant} value={receipt.tenantName} />
          <ReceiptRow label={tr.portfolio.receiptMonth} value={receipt.monthLabel} />
          <ReceiptRow
            label={tr.portfolio.receiptPaid}
            value={formatMoneyTr(receipt.paidAmountMinor, currency)}
          />
          <ReceiptRow
            label={tr.portfolio.receiptRemaining}
            value={formatMoneyTr(receipt.remainingAmountMinor, currency)}
          />
          <ReceiptRow
            label={tr.portfolio.receiptStatus}
            value={statusLabel(receipt.paymentStatus)}
          />
        </View>
      ) : null}
      {receipt ? (
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr.portfolio.receiptCopy}
            disabled={busy}
            onPress={() => void handleCopy()}
            style={[styles.btn, { backgroundColor: colors.accentPrimary, opacity: busy ? 0.7 : 1 }]}
          >
            <Text style={[typography.label, { color: colors.accentOnPrimary }]}>
              {tr.portfolio.receiptCopy}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr.portfolio.receiptShare}
            disabled={busy}
            onPress={() => void handleShare()}
            style={[styles.btn, styles.ghost, { borderColor: colors.borderDefault, opacity: busy ? 0.7 : 1 }]}
          >
            <Text style={[typography.label, { color: colors.accentPrimary }]}>
              {tr.portfolio.receiptShare}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr.portfolio.receiptPrint}
            disabled={busy}
            onPress={() => void handlePrint()}
            style={[styles.btn, styles.ghost, { borderColor: colors.borderDefault, opacity: busy ? 0.7 : 1 }]}
          >
            <Text style={[typography.label, { color: colors.accentPrimary }]}>
              {tr.portfolio.receiptPrint}
            </Text>
          </Pressable>
        </View>
      ) : null}
      {infoText ? (
        <Text style={[typography.caption, { color: colors.statusSuccessFg }]}>{infoText}</Text>
      ) : null}
    </FormSheet>
  );
}

function ReceiptRow(props: { label: string; value: string }): React.JSX.Element {
  const colors = useColors();
  return (
    <View style={styles.row}>
      <Text style={[typography.caption, styles.label, { color: colors.textSecondary }]}>
        {props.label}
      </Text>
      <Text style={[typography.body, styles.value, { color: colors.textPrimary }]}>{props.value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space[4],
    gap: space[2],
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: space[3],
  },
  label: { width: '38%' },
  value: { flex: 1, textAlign: 'right' },
  actions: { gap: space[2] },
  btn: {
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: {
    borderWidth: 1,
    backgroundColor: 'transparent',
  },
});
