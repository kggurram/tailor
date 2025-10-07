// src/types/pdfjs-dist.d.ts
declare module "pdfjs-dist/build/pdf.mjs" {
  export const GlobalWorkerOptions: {
    workerSrc?: string | undefined;
  };
  export function getDocument(arg: any): { promise: Promise<any> };
}
