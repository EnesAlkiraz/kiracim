import { Platform, Share } from 'react-native';

interface ClipboardApi {
  writeText: (value: string) => Promise<void>;
}

interface ShareNavigator {
  clipboard?: ClipboardApi;
  share?: (data: { title?: string; text?: string }) => Promise<void>;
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

interface PrintIframe {
  style: { cssText: string };
  setAttribute: (name: string, value: string) => void;
  contentWindow: {
    document: PrintDocument;
    focus: () => void;
    print: () => void;
  } | null;
}

interface PrintHost {
  print?: () => void;
  open?: (url: string, target: string) => PrintPopup | null;
  document?: {
    body?: {
      appendChild: (node: PrintIframe) => void;
      removeChild: (node: PrintIframe) => void;
    };
    createElement: (tag: string) => PrintIframe;
  };
}

function browserNavigator(): ShareNavigator | undefined {
  return (globalThis as unknown as { navigator?: ShareNavigator }).navigator;
}

function browserWindow(): PrintHost | undefined {
  return (globalThis as unknown as { window?: PrintHost }).window;
}

function browserDocument(): CopyDocument | undefined {
  return (globalThis as unknown as { document?: CopyDocument }).document;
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

export async function copyTextToClipboard(text: string): Promise<boolean> {
  const clipboard = browserNavigator()?.clipboard;
  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      /* web execCommand / native fallback below */
    }
  }
  if (copyWithExecCommand(text)) return true;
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

function printViaIframe(html: string): boolean {
  const host = browserWindow();
  const doc = host?.document;
  if (!doc?.body) return false;
  try {
    const iframe = doc.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText =
      'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none';
    doc.body.appendChild(iframe);
    const frameWindow = iframe.contentWindow;
    if (!frameWindow) {
      doc.body.removeChild(iframe);
      return false;
    }
    frameWindow.document.open();
    frameWindow.document.write(html);
    frameWindow.document.close();
    frameWindow.focus();
    frameWindow.print();
    setTimeout(() => {
      try {
        doc.body?.removeChild(iframe);
      } catch {
        /* iframe may already be gone */
      }
    }, 1500);
    return true;
  } catch {
    return false;
  }
}

export function printHtmlDocument(html: string): boolean {
  const host = browserWindow();
  if (!host) return false;

  if (printViaIframe(html)) return true;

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
