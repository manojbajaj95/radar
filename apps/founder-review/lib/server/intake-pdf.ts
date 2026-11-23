import { PDFParse } from "pdf-parse";

import { MAX_PDF_BYTES, type Source } from "@/lib/review";
import { RequestError } from "./request";

export async function readDeck(file: File): Promise<Source[]> {
  if (!file.size || file.size > MAX_PDF_BYTES) {
    throw new RequestError("Upload a PDF of up to 4 MB.", 413);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new RequestError("Upload a text-based PDF deck.");
  }
  const pdf = new PDFParse({ data: bytes, isEvalSupported: false });
  try {
    const info = await pdf.getInfo();
    if (info.total > 40) throw new RequestError("Upload a deck with 40 slides or fewer.", 413);
    const result = await pdf.getText();
    const slides = result.pages.flatMap(({ num, text }) => {
      const excerpt = text.trim();
      return excerpt ? [{ id: `slide-${num}`, label: `Deck · slide ${num}`, kind: "deck" as const, excerpt }] : [];
    });
    if (!slides.length) throw new RequestError("No text was found in the PDF. Paste the relevant slides as text.");
    if (slides.reduce((total, slide) => total + slide.excerpt.length, 0) > 45_000) {
      throw new RequestError("The PDF contains too much text. Upload the relevant slides or paste an excerpt.", 413);
    }
    return slides;
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError("Could not read this PDF. Try an unlocked, text-based copy.");
  } finally {
    await pdf.destroy();
  }
}
