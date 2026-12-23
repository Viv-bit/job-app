import mammoth from "mammoth";
import { extractText } from "unpdf";

export const MAX_CV_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_CV_TEXT_CHARS = 100_000;

export type SupportedCvFormat = "pdf" | "docx" | "markdown" | "text";

export interface ExtractedCvResult {
  markdown: string;
  fileName: string;
  charCount: number;
  format: SupportedCvFormat;
}

export class CvExtractionError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "CvExtractionError";
    this.statusCode = statusCode;
  }
}

function getFileExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex === -1) {
    return "";
  }
  return fileName.slice(dotIndex).toLowerCase();
}

function detectFormat(fileName: string, mimeType: string): SupportedCvFormat {
  const ext = getFileExtension(fileName);
  const normalizedMime = mimeType.toLowerCase();

  if (ext === ".doc" || normalizedMime === "application/msword") {
    throw new CvExtractionError(
      "Legacy .doc files are not supported. Please re-save your CV as .docx or .pdf and try again.",
    );
  }

  if (ext === ".pdf" || normalizedMime === "application/pdf") {
    return "pdf";
  }

  if (
    ext === ".docx" ||
    normalizedMime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }

  if (ext === ".md" || ext === ".markdown" || normalizedMime === "text/markdown") {
    return "markdown";
  }

  if (ext === ".txt" || normalizedMime === "text/plain") {
    return "text";
  }

  throw new CvExtractionError(
    "Unsupported file type. Please upload a .pdf, .docx, .md, or .txt file.",
  );
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  try {
    const result = await extractText(bytes, { mergePages: false });
    const pages = Array.isArray(result.text) ? result.text : [result.text];
    return pages.join("\n\n");
  } catch {
    throw new CvExtractionError(
      "Could not read this PDF file. Please verify it is a valid, non-password-protected PDF.",
    );
  }
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  try {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  } catch {
    throw new CvExtractionError(
      "Could not read this .docx file. Please verify it is a valid Word document.",
    );
  }
}

export async function extractCvTextFromFile(
  file: File,
): Promise<ExtractedCvResult> {
  if (file.size === 0) {
    throw new CvExtractionError("The uploaded file is empty.");
  }

  if (file.size > MAX_CV_FILE_BYTES) {
    throw new CvExtractionError("File is too large. Maximum size is 5 MB.");
  }

  const format = detectFormat(file.name, file.type);
  const arrayBuffer = await file.arrayBuffer();

  let rawText: string;
  if (format === "pdf") {
    rawText = await extractPdfText(new Uint8Array(arrayBuffer));
  } else if (format === "docx") {
    rawText = await extractDocxText(Buffer.from(arrayBuffer));
  } else {
    rawText = new TextDecoder("utf-8").decode(arrayBuffer);
  }

  const markdown = normalizeExtractedText(rawText);

  if (!markdown) {
    throw new CvExtractionError(
      format === "pdf"
        ? "No selectable text was found in this PDF (it may be a scanned image). Please upload a text-based PDF or .docx file."
        : "No text content was found in the uploaded file.",
    );
  }

  const truncated =
    markdown.length > MAX_CV_TEXT_CHARS
      ? markdown.slice(0, MAX_CV_TEXT_CHARS)
      : markdown;

  return {
    markdown: truncated,
    fileName: file.name,
    charCount: truncated.length,
    format,
  };
}
