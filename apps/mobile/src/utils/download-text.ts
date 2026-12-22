interface DownloadAnchor {
  href: string;
  download: string;
  click: () => void;
}

interface DownloadDocument {
  createElement: (tag: string) => DownloadAnchor;
}

interface DownloadUrlApi {
  createObjectURL: (blob: unknown) => string;
  revokeObjectURL: (url: string) => void;
}

interface DownloadBlobCtor {
  new (parts: string[], options: { type: string }): unknown;
}

export function downloadTextFile(filename: string, body: string, mime: string): boolean {
  const root = globalThis as unknown as {
    document?: DownloadDocument;
    URL?: DownloadUrlApi;
    Blob?: DownloadBlobCtor;
  };
  if (!root.document || !root.URL || !root.Blob) return false;
  const blob = new root.Blob([body], { type: mime });
  const url = root.URL.createObjectURL(blob);
  const anchor = root.document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  root.URL.revokeObjectURL(url);
  return true;
}
