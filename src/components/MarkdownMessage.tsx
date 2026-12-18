"use client";

import React from "react";

/**
 * Rich, XSS-safe React Markdown renderer for Neon Copilot clinical responses:
 * - Headings (# .. ####)
 * - Paragraphs & blockquotes (> ...)
 * - Unordered & ordered lists (including nested indented bullets)
 * - Tables with <br> multi-line cell support
 * - Nested inline formatting: **bold**, *italic*, `code`, [links](url), and <br>
 */

function renderInline(text: string, keyPrefix = "in"): React.ReactNode[] {
  // Split on HTML <br> tags first so multi-line table cells render cleanly
  const brSegments = text.split(/<br\s*\/?>/gi);
  if (brSegments.length > 1) {
    const out: React.ReactNode[] = [];
    brSegments.forEach((seg, idx) => {
      if (idx > 0) out.push(<br key={`${keyPrefix}-br-${idx}`} />);
      out.push(...renderInlineNoBr(seg, `${keyPrefix}-s${idx}`));
    });
    return out;
  }
  return renderInlineNoBr(text, keyPrefix);
}

function renderInlineNoBr(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: [label](https://...), `code`, **bold**, or *italic*
  const pattern =
    /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|`([^`]+)`|\*\*([\s\S]+?)\*\*|\*([^*\n]+?)\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const [, , linkText, linkUrl, codeText, boldText, italicText] = match;
    if (linkText && linkUrl) {
      nodes.push(
        <a
          key={`${keyPrefix}-a-${idx}`}
          href={linkUrl}
          target="_blank"
          rel="noreferrer"
          className="font-medium text-teal-700 underline decoration-teal-300 underline-offset-2 hover:text-teal-900"
        >
          {linkText}
        </a>
      );
    } else if (codeText !== undefined) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded bg-stone-200/75 px-1.5 py-0.5 font-mono text-[12px] text-teal-900"
        >
          {codeText}
        </code>
      );
    } else if (boldText !== undefined) {
      nodes.push(
        <strong
          key={`${keyPrefix}-b-${idx}`}
          className="font-semibold text-slate-900"
        >
          {renderInlineNoBr(boldText, `${keyPrefix}-bi${idx}`)}
        </strong>
      );
    } else if (italicText !== undefined) {
      nodes.push(
        <em key={`${keyPrefix}-i-${idx}`} className="italic text-slate-700">
          {renderInlineNoBr(italicText, `${keyPrefix}-ii${idx}`)}
        </em>
      );
    }

    lastIndex = pattern.lastIndex;
    idx += 1;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("-")) return false;
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(trimmed);
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

export function MarkdownMessage({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trimEnd();

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${i}`} className="my-3.5 border-stone-200" />);
      i += 1;
      continue;
    }

    // Headings (# to ####)
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const text = hMatch[2];
      blocks.push(
        <h3
          key={`h-${i}`}
          className={
            level <= 2
              ? "mt-4 font-serif text-[17px] font-semibold text-slate-900 first:mt-0"
              : "mt-3.5 font-serif text-[15px] font-semibold text-teal-900 first:mt-0"
          }
        >
          {renderInline(text, `h-${i}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="my-2.5 rounded-r-lg border-l-3 border-teal-600 bg-teal-50/50 px-3.5 py-2 text-sm leading-relaxed text-slate-700"
        >
          {renderInline(quoteLines.join(" "), `bq-${i}`)}
        </blockquote>
      );
      continue;
    }

    // Markdown table
    if (
      line.trim().includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headerCells = parseTableRow(line);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (
        i < lines.length &&
        lines[i].trim().includes("|") &&
        lines[i].trim() !== ""
      ) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-3 overflow-x-auto rounded-xl border border-stone-200 bg-white shadow-2xs"
        >
          <table className="w-full min-w-[480px] border-collapse text-left text-xs">
            <thead className="bg-stone-50 font-semibold text-slate-700">
              <tr>
                {headerCells.map((h, hi) => (
                  <th
                    key={hi}
                    className="border-b border-stone-200 px-3.5 py-2.5 align-top"
                  >
                    {renderInline(h, `th-${i}-${hi}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((row, ri) => (
                <tr key={ri} className="odd:bg-white even:bg-stone-50/40">
                  {row.map((cell, ci) => (
                    <td
                      key={ci}
                      className="px-3.5 py-2.5 align-top leading-relaxed text-slate-700"
                    >
                      {renderInline(cell, `td-${i}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: Array<{ text: string; nested: boolean }> = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        const indent = lines[i].match(/^(\s*)/)?.[1].length ?? 0;
        items.push({
          text: lines[i].replace(/^\s*[-*•]\s+/, "").trim(),
          nested: indent >= 2,
        });
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-2 space-y-1.5 pl-4">
          {items.map((item, li) => (
            <li
              key={li}
              className={`list-disc text-sm leading-relaxed text-slate-800 marker:text-teal-600 ${
                item.nested ? "ml-5" : ""
              }`}
            >
              {renderInline(item.text, `ul-${i}-${li}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, "").trim());
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-2 space-y-1.5 pl-5">
          {items.map((item, li) => (
            <li
              key={li}
              className="list-decimal text-sm leading-relaxed text-slate-800 marker:font-semibold marker:text-teal-800"
            >
              {renderInline(item, `ol-${i}-${li}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,4}\s|---+|\s*[-*•]\s+|\s*\d+\.\s+|\s*>)/.test(lines[i]) &&
      !(
        lines[i].trim().includes("|") &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1])
      )
    ) {
      paraLines.push(lines[i].trimEnd());
      i += 1;
    }
    blocks.push(
      <p
        key={`p-${i}`}
        className="my-2 text-sm leading-relaxed text-slate-800 first:mt-0"
      >
        {renderInline(paraLines.join(" "), `p-${i}`)}
      </p>
    );
  }

  return <div className="space-y-0.5">{blocks}</div>;
}
