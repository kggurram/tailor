// src/types/pdfjs-dist.d.ts

declare module "pdfjs-dist/build/pdf.mjs" {
  /** Minimal shape we need for worker config */
  export const GlobalWorkerOptions: {
    workerSrc?: string | undefined;
  };

  /** Minimal text item/content types used by getTextContent() */
  export interface TextItem {
    str?: string;
  }
  export interface TextContent {
    items: TextItem[];
  }

  /** Minimal page/document proxies used by our extractor */
  export interface PDFPageProxy {
    getTextContent(): Promise<TextContent>;
  }

  export interface PDFDocumentProxy {
    numPages: number;
    getPage(pageNumber: number): Promise<PDFPageProxy>;
  }

  /** Minimal accepted inputs for getDocument() in our usage */
  export type PDFDocumentInput =
    | { data: Uint8Array }
    | string
    | URL
    | ArrayBuffer;

  export function getDocument(src: PDFDocumentInput): {
    promise: Promise<PDFDocumentProxy>;
  };
}
