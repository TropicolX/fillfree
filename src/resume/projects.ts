import type { Block } from './blocks';
import { readRange } from './dates';
import { BULLET, LINK } from './patterns';

/**
 * A project from its block: "Route Planner — a tool for dispatchers · github.com/kofi/routes", or
 * "Tide Tables | Swift, SwiftUI", whose part before the bar is its name, though it be its address.
 */
export function projectOf(block: Block): {
  name: string;
  url: string;
  summary: string;
} {
  const url = LINK.exec(block.heading)?.[0] ?? block.link;
  const bar = /\s+\|\s+/.exec(block.heading);
  if (bar) {
    const name = block.heading.slice(0, bar.index).trim();
    const summary = block.heading
      .slice(bar.index + bar[0].length)
      .replace(url, '')
      .replace(/^[\s·|—–-]+|[\s·|—–-]+$/g, '')
      .trim();
    // A bar before nothing but a link only sets the link apart: what the project is comes before
    // it, after a dash or a colon, as before ("Route Planner — a tool for dispatchers | link").
    if (summary !== '') return { name, url, summary };
  }
  const rest = block.heading
    .replace(url, '')
    .replace(/(?:\s*[·|—–-]\s*)+$/, '')
    .trim();
  // At the first dash or colon only: what it is may hold another.
  const separator = /\s+[—–-]\s+|\s*:\s+/.exec(rest);
  const name = separator ? rest.slice(0, separator.index).trim() : rest;
  const summary = separator ? rest.slice(separator.index + separator[0].length).trim() : '';
  return { name: name === '' ? url : name, url, summary };
}

/** A credential or licence number: after its keyword, and holding a digit, so "Class A" isn't one. */
const CREDENTIAL =
  /\b(?:[Cc]redential(?:\s+(?:ID|Id|id))?|[Ll]icen[cs]e(?:\s+(?:[Nn]o\.?|[Nn]umber))?)\s*[:#.]?\s*((?=[A-Za-z-]*\d)[A-Za-z0-9][A-Za-z0-9-]{3,})\b/;
/**
 * A date at the end of a line, after a comma, a dash, a bracket or a column gap: ", March 2024",
 * "(2022)", "⇥2016".
 */
const TRAILING_DATE = /(?:,|\t| {2,}|\s[—–-]|\()\s*((?:[a-z]+\.?\s+)?(?:19|20)\d{2})\)?\s*$/i;
/** A date at the start of a line, before a column gap, as a dates column sets it: "Oct 2017⇥". */
const LEADING_DATE = /^((?:[a-z]+\.?\s+)?(?:19|20)\d{2})(?:\t| {2,})\s*/i;

export interface Certification {
  name: string;
  issuer: string;
  date: string | null;
  url: string;
  credentialId: string;
}

/**
 * A name with its issuer in brackets at the end: "Google UX Design Certificate (Coursera)". An
 * acronym in brackets is part of the name, not an issuer: "Project Management Professional (PMP)".
 */
function issuerInBrackets(text: string): RegExpExecArray | null {
  const bracketed = /^(.+?)\s*\(([^)]+)\)$/.exec(text);
  return bracketed && !/^[A-Z0-9][A-Z0-9&+.\s-]{0,11}$/.test(bracketed[2] ?? '') ? bracketed : null;
}

/**
 * A certification from its line: "AWS Certified Solutions Architect – Associate, Amazon Web
 * Services, 2023", "Google UX Design Certificate (Coursera), 2022", "PMP — Project Management
 * Institute — 2021". Names often hold a dash, so the issuer is in brackets, after the last comma,
 * or else after a dash.
 */
export function certificationOf(
  line: string,
  { split = true }: { split?: boolean } = {},
): Certification {
  let text = line.replace(BULLET, '').trim();
  const url = LINK.exec(text)?.[0] ?? '';
  text = text.replace(url, '');
  const credential = CREDENTIAL.exec(text);
  if (credential) text = text.replace(credential[0], '');
  text = text.replace(/[\s,·|—–-]+$/, '');
  const leading = LEADING_DATE.exec(text);
  const first = leading ? readRange(leading[1] ?? '') : undefined;
  if (leading && first) text = text.slice(leading[0].length);
  const dated = first ? null : TRAILING_DATE.exec(text);
  const range = first ?? (dated ? readRange(dated[1] ?? '') : undefined);
  if (dated && range) text = text.slice(0, dated.index);
  text = text.replace(/[\s,·|—–-]+$/, '').trim();
  const bracketed = issuerInBrackets(text);
  const comma = /^(.+),\s*([^,]+)$/.exec(text);
  const dash = /^(.+?)\s+[—–-]\s+(.+)$/.exec(text);
  const [, name = text, issuer = ''] = split ? (bracketed ?? comma ?? dash ?? []) : [];
  return {
    name: name.trim(),
    issuer: issuer.trim(),
    date: range?.start ?? null,
    url,
    credentialId: credential?.[1] ?? '',
  };
}

/** A line that only says more about the certification above it: when, its number, its link. */
const ATTRIBUTE =
  /^(?:issued|expires|expired|expiry|valid\s+until|credential|licen[cs]e\s+(?:no|number))\b/i;
const isAttribute = (line: string) =>
  ATTRIBUTE.test(line) || readRange(line) !== undefined || (!/\s/.test(line) && LINK.test(line));

/** A plain name and nothing else, as an issuer on its own line is: "Amazon Web Services". */
const isPlainName = (line: string) =>
  !/[\d,()—–]|\s-\s|·/.test(line) && line.split(/\s+/).length <= 6;

/** Whether a certification's line names its issuer or date too: "CPR Certified, Red Cross, 2020". */
const wholeOnOneLine = (line: string) =>
  line.includes(',') ||
  issuerInBrackets(line) !== null ||
  certificationOf(line, { split: false }).date !== null;

/** The date a line gives: "Issued Mar 2024", or a date alone. Never an expiry date. */
function issuedIn(line: string): string | null {
  const issued = /\bissued\s+(?:on\s+)?([a-z]+\.?\s+\d{4}|\d{1,2}\/\d{4}|\d{4})/i.exec(line);
  if (issued) return readRange(issued[1] ?? '')?.start ?? null;
  return /^(?:expires|expired|expiry|valid)/i.test(line) ? null : (readRange(line)?.start ?? null);
}

/**
 * A section's certifications. One can take several lines, as LinkedIn sets them: its name, its
 * issuer, then "Issued Mar 2024 · Credential ID ABC123". Lines that only say more (when, a number,
 * a link) join the certification above; a plain name joins it as its issuer only when such a line
 * comes next. The name is split for its issuer only when no issuer line follows, since names often
 * hold a dash ("AWS Certified Developer – Associate").
 */
export function certificationsOf(lines: readonly string[]): Certification[] {
  const texts = lines.map((line) => line.replace(BULLET, '').trim()).filter(Boolean);
  const groups: { head: string; issuer: string; more: string[]; whole: boolean }[] = [];
  texts.forEach((text, index) => {
    const current = groups.at(-1);
    if (isAttribute(text)) {
      current?.more.push(text);
      return;
    }
    const next = texts[index + 1];
    const issuerLine =
      current?.issuer === '' &&
      !current.whole &&
      current.more.length === 0 &&
      isPlainName(text) &&
      next !== undefined &&
      isAttribute(next);
    if (issuerLine) current.issuer = text;
    // A line with a comma, a bracket or a date already names its issuer or date: whole on one
    // line, so the plain line after it is the next certification. A dash alone doesn't count:
    // names hold dashes.
    else groups.push({ head: text, issuer: '', more: [], whole: wholeOnOneLine(text) });
  });
  return groups
    .map(({ head, issuer, more }) => {
      const read = certificationOf(head, { split: issuer === '' });
      for (const line of more) {
        read.date ??= issuedIn(line);
        if (read.credentialId === '') read.credentialId = CREDENTIAL.exec(line)?.[1] ?? '';
        if (read.url === '') read.url = LINK.exec(line)?.[0] ?? '';
      }
      return issuer === '' ? read : { ...read, issuer };
    })
    .filter(({ name }) => name !== '');
}
