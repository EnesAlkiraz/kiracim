import { Platform, Share } from 'react-native';

interface ClipboardApi {
  writeText: (value: string) => Promise<void>;
}

interface ShareNavigator {
  clipboard?: ClipboardApi;
  share?: (data: { title?: string; text?: string }) => Promise<void>;
}

interface PrintDocument {
  open: () => void;
  write: (html: string) => void;
  close: () => void;
}

interface PrintPopup {
  document: PrintDocument;
  focus: () => void;
  print: () => void;
}

interface PrintHost {
  print?: () => void;
  open?: (url: string, target: string) => PrintPopup | null;
}

function browserNavigator(): ShareNavigator | undefined {
  return (globalThis as unknown as { navigator?: ShareNavigator }).navigator;
}

function browserWindow(): PrintHost | undefined {
  return (globalThis as unknown as { window?: PrintHost }).window;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  const clipboard = browserNavigator()?.clipboard;
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      /* native fallback below */
    }
  }
  try {
    await Share.share({ message: text });
    return true;
  } catch {
    return false;
  }
}

export async function sharePlainText(title: string, text: string): Promise<boolean> {
  const nav = browserNavigator();
  if (Platform.OS === 'web' && typeof nav?.share === 'function') {
    try {
      await nav.share({ title, text });
      return true;
    } catch {
      /* fall through to copy */
    }
  }
  try {
    const result = await Share.share({ title, message: text });
    if (result.action === Share.dismissedAction) {
      return copyTextToClipboard(text);
    }
    return true;
  } catch {
    return copyTextToClipboard(text);
  }
}

export function printHtmlDocument(html: string): boolean {
  const host = browserWindow();
  if (!host) return false;
  const popup = host.open?.('', '_blank') ?? null;
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    popup.print();
    return true;
  }
  if (typeof host.print === 'function') {
    host.print();
    return true;
  }
  return false;
}
