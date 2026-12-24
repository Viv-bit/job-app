import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  TabStopPosition,
  TabStopType,
  TextRun,
} from "docx";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

export type CvBlock =
  | { type: "header_title"; runs: InlineRun[] }
  | { type: "header_subtitle"; runs: InlineRun[] }
  | { type: "section"; title: string }
  | { type: "split_line"; left: InlineRun[]; right: InlineRun[] }
  | { type: "bullet"; runs: InlineRun[] }
  | { type: "paragraph"; runs: InlineRun[] };

function stripLatexComments(source: string): string {
  return source
    .split(/\r?\n/)
    .map((line) => {
      let result = "";
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === "%" && line[i - 1] !== "\\") {
          break;
        }
        result += ch;
      }
      return result;
    })
    .join("\n");
}

function unescapeLatexText(text: string): string {
  return text
    .replace(/\\href\{[^{}]*\}\{([^{}]*)\}/g, "$1")
    .replace(/\\url\{([^{}]*)\}/g, "$1")
    .replace(/\\textbar\b/g, "|")
    .replace(/\\textbullet\b/g, "•")
    .replace(/\\&/g, "&")
    .replace(/\\%/g, "%")
    .replace(/\\\$/g, "$")
    .replace(/\\_/g, "_")
    .replace(/\\#/g, "#")
    .replace(/\\\{/g, "{")
    .replace(/\\\}/g, "}")
    .replace(/\\~/g, "~")
    .replace(/~/g, " ")
    .replace(/---/g, "—")
    .replace(/--/g, "–")
    .replace(/``/g, '"')
    .replace(/''/g, '"')
    .replace(/\\(?:LARGE|Large|large|Huge|huge|normalsize|small|footnotesize|tiny|bfseries|itshape|scshape|noindent|centering|raggedright|par|smallskip|medskip|bigskip|newline)\b/g, "")
    .replace(/\\(?:vspace|hspace|setlength|setlist|pagestyle|thispagestyle|titleformat|titlespacing|hypersetup)\*?\{[^{}]*\}(?:\{[^{}]*\})?/g, "")
    .replace(/\\\\(?:\[[^\]]*\])?/g, " ")
    .replace(/\s+/g, " ");
}

function extractBracedArg(
  input: string,
  startIndex: number,
): { content: string; endIndex: number } | null {
  if (input[startIndex] !== "{") {
    return null;
  }
  let depth = 0;
  let content = "";
  for (let i = startIndex; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "\\" && i + 1 < input.length) {
      content += ch + input[i + 1];
      i += 1;
      continue;
    }
    if (ch === "{") {
      if (depth > 0) content += ch;
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return { content, endIndex: i + 1 };
      }
      content += ch;
    } else {
      content += ch;
    }
  }
  return null;
}

export function parseInlineRuns(
  raw: string,
  inherited: { bold?: boolean; italic?: boolean } = {},
): InlineRun[] {
  const runs: InlineRun[] = [];
  let buffer = "";

  const flush = (): void => {
    const cleaned = unescapeLatexText(buffer);
    if (cleaned) {
      runs.push({
        text: cleaned,
        bold: inherited.bold,
        italic: inherited.italic,
      });
    }
    buffer = "";
  };

  let i = 0;
  while (i < raw.length) {
    if (raw[i] === "\\") {
      const rest = raw.slice(i);
      const formatMatch = rest.match(
        /^\\(textbf|textit|emph|underline|textsc|href|url)\b/,
      );
      if (formatMatch) {
        const cmd = formatMatch[1];
        const afterCmd = i + formatMatch[0].length;
        if (cmd === "href") {
          const urlArg = extractBracedArg(raw, afterCmd);
          const labelArg = urlArg
            ? extractBracedArg(raw, urlArg.endIndex)
            : null;
          if (urlArg && labelArg) {
            flush();
            runs.push(...parseInlineRuns(labelArg.content, inherited));
            i = labelArg.endIndex;
            continue;
          }
        } else {
          const arg = extractBracedArg(raw, afterCmd);
          if (arg) {
            flush();
            if (cmd === "textbf") {
              runs.push(
                ...parseInlineRuns(arg.content, { ...inherited, bold: true }),
              );
            } else if (cmd === "textit" || cmd === "emph") {
              runs.push(
                ...parseInlineRuns(arg.content, { ...inherited, italic: true }),
              );
            } else if (cmd === "textsc") {
              runs.push(
                ...parseInlineRuns(arg.content.toUpperCase(), inherited),
              );
            } else {
              runs.push(...parseInlineRuns(arg.content, inherited));
            }
            i = arg.endIndex;
            continue;
          }
        }
      }
    }

    if (raw[i] === "{" && raw[i - 1] !== "\\") {
      const group = extractBracedArg(raw, i);
      if (group) {
        flush();
        runs.push(...parseInlineRuns(group.content, inherited));
        i = group.endIndex;
        continue;
      }
    }

    buffer += raw[i];
    i += 1;
  }

  flush();

  // Merge adjacent runs with identical styling and trim outer whitespace
  const merged: InlineRun[] = [];
  for (const run of runs) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Boolean(prev.bold) === Boolean(run.bold) &&
      Boolean(prev.italic) === Boolean(run.italic)
    ) {
      prev.text += run.text;
    } else {
      merged.push({ ...run });
    }
  }

  if (merged.length > 0) {
    const first = merged[0];
    const last = merged[merged.length - 1];
    if (first) first.text = first.text.replace(/^\s+/, "");
    if (last) last.text = last.text.replace(/\s+$/, "");
  }

  return merged.filter((r) => r.text.length > 0);
}

function runsToPlainText(runs: InlineRun[]): string {
  return runs.map((r) => r.text).join("").trim();
}

export function parseLatexDocument(latexSource: string): CvBlock[] {
  const withoutComments = stripLatexComments(latexSource);
  const beginDocIdx = withoutComments.indexOf("\\begin{document}");
  const endDocIdx = withoutComments.lastIndexOf("\\end{document}");

  const body =
    beginDocIdx !== -1
      ? withoutComments.slice(
          beginDocIdx + "\\begin{document}".length,
          endDocIdx !== -1 ? endDocIdx : undefined,
        )
      : withoutComments;

  const blocks: CvBlock[] = [];
  let inCenter = false;
  let seenHeaderTitle = false;
  let currentParagraphLines: string[] = [];

  const flushParagraph = (): void => {
    if (currentParagraphLines.length === 0) return;
    const joined = currentParagraphLines.join(" ").trim();
    currentParagraphLines = [];
    if (!joined) return;

    if (joined.includes("\\hfill")) {
      const [leftRaw, ...rightParts] = joined.split("\\hfill");
      const left = parseInlineRuns(leftRaw ?? "");
      const right = parseInlineRuns(rightParts.join(" "));
      if (left.length > 0 || right.length > 0) {
        blocks.push({ type: "split_line", left, right });
      }
      return;
    }

    const runs = parseInlineRuns(joined);
    if (runs.length > 0) {
      blocks.push({ type: "paragraph", runs });
    }
  };

  const rawLines = body.split(/\r?\n/);

  for (const rawLine of rawLines) {
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      continue;
    }

    if (/^\\begin\{center\}/.test(line)) {
      flushParagraph();
      inCenter = true;
      continue;
    }

    if (/^\\end\{center\}/.test(line)) {
      inCenter = false;
      continue;
    }

    if (
      /^\\(?:begin|end)\{(?:itemize|enumerate|document|minipage|tabular\*?)\}/.test(
        line,
      ) ||
      /^\\(?:hrule|vspace|hspace|pagestyle|thispagestyle|noindent$|smallskip|medskip|bigskip)/.test(
        line,
      )
    ) {
      flushParagraph();
      continue;
    }

    if (inCenter) {
      const subLines = line.split(/\\\\(?:\[[^\]]*\])?/);
      for (const sub of subLines) {
        const trimmedSub = sub.trim();
        if (!trimmedSub) continue;
        const runs = parseInlineRuns(trimmedSub);
        if (runs.length === 0) continue;

        if (!seenHeaderTitle) {
          seenHeaderTitle = true;
          blocks.push({
            type: "header_title",
            runs: runs.map((r) => ({ ...r, bold: true })),
          });
        } else {
          blocks.push({ type: "header_subtitle", runs });
        }
      }
      continue;
    }

    const sectionMatch = line.match(/^\\(?:sub)?section\*?\{(.+)\}$/);
    if (sectionMatch) {
      flushParagraph();
      const title = runsToPlainText(parseInlineRuns(sectionMatch[1] ?? ""));
      if (title) {
        blocks.push({ type: "section", title });
      }
      continue;
    }

    const itemMatch = line.match(/^\\item(?:\[[^\]]*\])?\s*(.*)$/);
    if (itemMatch) {
      flushParagraph();
      const runs = parseInlineRuns(itemMatch[1] ?? "");
      if (runs.length > 0) {
        blocks.push({ type: "bullet", runs });
      }
      continue;
    }

    if (line.includes("\\hfill")) {
      flushParagraph();
      const [leftRaw, ...rightParts] = line.split("\\hfill");
      const left = parseInlineRuns(leftRaw ?? "");
      const right = parseInlineRuns(rightParts.join(" "));
      if (left.length > 0 || right.length > 0) {
        blocks.push({ type: "split_line", left, right });
      }
      continue;
    }

    // Break explicit line breaks \\ inside body paragraphs
    if (line.endsWith("\\\\") || /\\\\\[[^\]]*\]$/.test(line)) {
      currentParagraphLines.push(line.replace(/\\\\(?:\[[^\]]*\])?$/, ""));
      flushParagraph();
      continue;
    }

    currentParagraphLines.push(line);
  }

  flushParagraph();
  return blocks;
}

/**
 * Sanitize text for PDF StandardFonts (WinAnsi encoding) so pdf-lib never
 * throws on uncommon Unicode characters.
 */
function sanitizeForWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, "-")
    .replace(/\u2014/g, " - ")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF\u2022]/g, "");
}

interface StyledWord {
  text: string;
  bold: boolean;
  italic: boolean;
}

function wrapRunsToLines(
  runs: InlineRun[],
  maxWidth: number,
  fontSize: number,
  pickFont: (bold: boolean, italic: boolean) => PDFFont,
): StyledWord[][] {
  const words: StyledWord[] = [];
  for (const run of runs) {
    const safeText = sanitizeForWinAnsi(run.text);
    const parts = safeText.split(/(\s+)/).filter((part) => part.length > 0);
    for (const part of parts) {
      words.push({
        text: part,
        bold: Boolean(run.bold),
        italic: Boolean(run.italic),
      });
    }
  }

  const lines: StyledWord[][] = [];
  let currentLine: StyledWord[] = [];
  let currentWidth = 0;

  for (const word of words) {
    const isSpace = /^\s+$/.test(word.text);
    if (isSpace && currentLine.length === 0) {
      continue;
    }

    const font = pickFont(word.bold, word.italic);
    const wordWidth = font.widthOfTextAtSize(word.text, fontSize);

    if (
      !isSpace &&
      currentLine.length > 0 &&
      currentWidth + wordWidth > maxWidth
    ) {
      // Trim trailing whitespace from finished line
      while (
        currentLine.length > 0 &&
        /^\s+$/.test(currentLine[currentLine.length - 1]?.text ?? "")
      ) {
        currentLine.pop();
      }
      lines.push(currentLine);
      currentLine = [word];
      currentWidth = wordWidth;
    } else {
      currentLine.push(word);
      currentWidth += wordWidth;
    }
  }

  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  return lines;
}

export async function compileLatexToPdf(
  latexSource: string,
): Promise<Uint8Array> {
  const blocks = parseLatexDocument(latexSource);
  const pdfDoc = await PDFDocument.create();

  const regular = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const bold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const italic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
  const boldItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic);

  const pickFont = (isBold: boolean, isItalic: boolean): PDFFont => {
    if (isBold && isItalic) return boldItalic;
    if (isBold) return bold;
    if (isItalic) return italic;
    return regular;
  };

  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const marginX = 46;
  const marginTop = 44;
  const marginBottom = 44;
  const contentWidth = pageWidth - marginX * 2;

  const inkDark = rgb(0.09, 0.09, 0.11);
  const inkMuted = rgb(0.28, 0.28, 0.32);
  const ruleColor = rgb(0.22, 0.22, 0.26);

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - marginTop;

  const ensureSpace = (neededHeight: number): void => {
    if (cursorY - neededHeight < marginBottom) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      cursorY = pageHeight - marginTop;
    }
  };

  const drawStyledLine = (
    words: StyledWord[],
    startX: number,
    y: number,
    fontSize: number,
    color = inkDark,
  ): void => {
    let x = startX;
    for (const word of words) {
      const font = pickFont(word.bold, word.italic);
      page.drawText(word.text, { x, y, size: fontSize, font, color });
      x += font.widthOfTextAtSize(word.text, fontSize);
    }
  };

  const measureLineWidth = (words: StyledWord[], fontSize: number): number =>
    words.reduce(
      (sum, word) =>
        sum + pickFont(word.bold, word.italic).widthOfTextAtSize(word.text, fontSize),
      0,
    );

  for (const block of blocks) {
    if (block.type === "header_title") {
      const fontSize = 18;
      const lineHeight = 22;
      const lines = wrapRunsToLines(block.runs, contentWidth, fontSize, pickFont);
      for (const line of lines) {
        ensureSpace(lineHeight);
        const width = measureLineWidth(line, fontSize);
        drawStyledLine(line, (pageWidth - width) / 2, cursorY, fontSize, inkDark);
        cursorY -= lineHeight;
      }
      cursorY -= 2;
    } else if (block.type === "header_subtitle") {
      const fontSize = 9.5;
      const lineHeight = 13.5;
      const lines = wrapRunsToLines(block.runs, contentWidth, fontSize, pickFont);
      for (const line of lines) {
        ensureSpace(lineHeight);
        const width = measureLineWidth(line, fontSize);
        drawStyledLine(line, (pageWidth - width) / 2, cursorY, fontSize, inkMuted);
        cursorY -= lineHeight;
      }
      cursorY -= 4;
    } else if (block.type === "section") {
      cursorY -= 8;
      ensureSpace(24);
      const title = sanitizeForWinAnsi(block.title.toUpperCase());
      page.drawText(title, {
        x: marginX,
        y: cursorY,
        size: 11,
        font: bold,
        color: inkDark,
      });
      cursorY -= 4;
      page.drawLine({
        start: { x: marginX, y: cursorY },
        end: { x: pageWidth - marginX, y: cursorY },
        thickness: 0.75,
        color: ruleColor,
      });
      cursorY -= 12;
    } else if (block.type === "split_line") {
      const fontSize = 10.5;
      const lineHeight = 14;
      ensureSpace(lineHeight + 4);
      const rightText = sanitizeForWinAnsi(runsToPlainText(block.right));
      const rightWidth = rightText
        ? regular.widthOfTextAtSize(rightText, 9.5)
        : 0;
      const leftMaxWidth = Math.max(120, contentWidth - rightWidth - 12);
      const leftLines = wrapRunsToLines(
        block.left,
        leftMaxWidth,
        fontSize,
        pickFont,
      );

      leftLines.forEach((line, index) => {
        ensureSpace(lineHeight);
        drawStyledLine(line, marginX, cursorY, fontSize, inkDark);
        if (index === 0 && rightText) {
          page.drawText(rightText, {
            x: pageWidth - marginX - rightWidth,
            y: cursorY,
            size: 9.5,
            font: italic,
            color: inkMuted,
          });
        }
        cursorY -= lineHeight;
      });
      cursorY -= 2;
    } else if (block.type === "bullet") {
      const fontSize = 10;
      const lineHeight = 13.8;
      const bulletIndent = 14;
      const lines = wrapRunsToLines(
        block.runs,
        contentWidth - bulletIndent,
        fontSize,
        pickFont,
      );
      lines.forEach((line, index) => {
        ensureSpace(lineHeight);
        if (index === 0) {
          page.drawText("•", {
            x: marginX + 4,
            y: cursorY,
            size: fontSize,
            font: bold,
            color: inkDark,
          });
        }
        drawStyledLine(line, marginX + bulletIndent, cursorY, fontSize, inkDark);
        cursorY -= lineHeight;
      });
      cursorY -= 1.5;
    } else if (block.type === "paragraph") {
      const fontSize = 10;
      const lineHeight = 14;
      const lines = wrapRunsToLines(block.runs, contentWidth, fontSize, pickFont);
      for (const line of lines) {
        ensureSpace(lineHeight);
        drawStyledLine(line, marginX, cursorY, fontSize, inkDark);
        cursorY -= lineHeight;
      }
      cursorY -= 4;
    }
  }

  return pdfDoc.save();
}

export async function compileLatexToDocx(latexSource: string): Promise<Buffer> {
  const blocks = parseLatexDocument(latexSource);
  const paragraphs: Paragraph[] = [];

  for (const block of blocks) {
    if (block.type === "header_title") {
      paragraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
          children: block.runs.map(
            (run) =>
              new TextRun({
                text: run.text,
                bold: true,
                size: 34,
                font: "Calibri",
              }),
          ),
        }),
      );
    } else if (block.type === "header_subtitle") {
      paragraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 120 },
          children: block.runs.map(
            (run) =>
              new TextRun({
                text: run.text,
                bold: run.bold,
                italics: run.italic,
                size: 20,
                color: "4B5563",
                font: "Calibri",
              }),
          ),
        }),
      );
    } else if (block.type === "section") {
      paragraphs.push(
        new Paragraph({
          spacing: { before: 200, after: 80 },
          border: {
            bottom: {
              color: "3F3F46",
              space: 3,
              style: BorderStyle.SINGLE,
              size: 6,
            },
          },
          children: [
            new TextRun({
              text: block.title.toUpperCase(),
              bold: true,
              size: 22,
              font: "Calibri",
            }),
          ],
        }),
      );
    } else if (block.type === "split_line") {
      const rightText = runsToPlainText(block.right);
      const children = [
        ...block.left.map(
          (run) =>
            new TextRun({
              text: run.text,
              bold: run.bold,
              italics: run.italic,
              size: 21,
              font: "Calibri",
            }),
        ),
        ...(rightText
          ? [
              new TextRun({
                text: `\t${rightText}`,
                italics: true,
                size: 20,
                color: "4B5563",
                font: "Calibri",
              }),
            ]
          : []),
      ];

      paragraphs.push(
        new Paragraph({
          spacing: { before: 100, after: 40 },
          tabStops: [
            {
              type: TabStopType.RIGHT,
              position: TabStopPosition.MAX,
            },
          ],
          children,
        }),
      );
    } else if (block.type === "bullet") {
      paragraphs.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 40 },
          children: block.runs.map(
            (run) =>
              new TextRun({
                text: run.text,
                bold: run.bold,
                italics: run.italic,
                size: 20,
                font: "Calibri",
              }),
          ),
        }),
      );
    } else if (block.type === "paragraph") {
      paragraphs.push(
        new Paragraph({
          spacing: { after: 80 },
          children: block.runs.map(
            (run) =>
              new TextRun({
                text: run.text,
                bold: run.bold,
                italics: run.italic,
                size: 20,
                font: "Calibri",
              }),
          ),
        }),
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 720,
              bottom: 720,
              left: 840,
              right: 840,
            },
          },
        },
        children: paragraphs,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
