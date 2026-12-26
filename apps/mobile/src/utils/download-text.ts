interface DownloadAnchor {
  href: string;
  download: string;
  click: () => void;
}

interface DownloadDocument {
  body?: {
    appendChild: (node: DownloadAnchor) => void;
    removeChild: (node: DownloadAnchor) => void;
  };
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
  if (root.document.body) {
    root.document.body.appendChild(anchor);
    anchor.click();
    root.document.body.removeChild(anchor);
  } else {
    anchor.click();
  }
  root.URL.revokeObjectURL(url);
  return true;
}
