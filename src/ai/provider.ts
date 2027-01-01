import type { z } from 'zod';
import type { ProviderRef } from './providers';

/**
 * One AI connection, whatever is behind it (SPEC 3): text, structured output checked against a schema,
 * streaming and cancel. Every adapter implements this, and every failure it reports
 * is a ProviderError, so the rest of fillfree never sees a provider's own error shapes.
 */
export interface Provider {
  /** The connection's id in settings, so the user's default can be found. */
  readonly id: string;
  readonly ref: ProviderRef;
  readonly capabilities: Capabilities;
  text(request: Request): Promise<TextAnswer>;
  /** The answer as a value that matches `schema`, or a ProviderError of kind `invalid-output`. */
  structured<T>(request: StructuredRequest<T>): Promise<StructuredAnswer<T>>;
  stream(request: Request): AsyncIterable<StreamEvent>;
  /**
   * Searches the web with the provider's own search tool, where it has one (`webSearch` in its
   * capabilities): the answer, and every page the search found.
   */
  search?(request: SearchRequest): Promise<SearchAnswer>;
}

/** What one connection's model can do. The router reads it; it never asks a model. */
export interface Capabilities {
  /** Good enough for the heavy tasks: tailoring, cover letters, Ask AI and the agent. */
  strong: boolean;
  /** Can answer in a given JSON shape, by schema or by a forced tool call. */
  structured: boolean;
  /** Can stream text as it's written. */
  streaming: boolean;
  /** The most input the model takes, in tokens. */
  contextTokens: number;
  /** Can search the web with the provider's own tool, and what that costs; absent where it can't. */
  webSearch?: WebSearch;
}

/**
 * A provider's web search, as its own price list has it, so fillfree can say what a search costs
 * before it runs one.
 */
export interface WebSearch {
  /** US dollars a search, before the tokens its results add to the request. */
  perSearch: number;
  /**
   * Whether its answer gives the words each page it cites said (`SearchAnswer.quoted`), so what it
   * found can be checked against the pages themselves. A search that gives only the pages'
   * addresses can't be.
   */
  quotes: boolean;
}

/**
 * Page text never goes into `content` as it is: the prompt builder marks it as page
 * content first (SPEC 2.4).
 */
export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface Request {
  messages: readonly Message[];
  /** A cap on the answer's length, where the provider takes one. */
  maxOutputTokens?: number;
  /**
   * `'off'` asks for the answer straight away, for a task done as well without thinking it over.
   * OpenRouter takes it, as its free models may think for minutes, and so does Claude. A model that
   * always thinks is asked to do less of it, and a Claude is told so in words as well. The others
   * are sent nothing, and think as they do.
   */
  thinking?: 'off';
  signal?: AbortSignal;
}

export interface StructuredRequest<T> extends Request {
  /** Names the shape for providers that need a name for a schema or tool ("job_fit"). */
  name: string;
  schema: z.ZodType<T>;
  /**
   * Told the answer's text so far each time more of it comes, so nobody has to wait for all of it:
   * the JSON as it's typed, with its end still missing. An AI that gives its answer all at once
   * never tells it anything, and one asked again starts over.
   */
  onText?: (soFar: string) => void;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface SearchRequest extends Request {
  /** The most searches the provider may run for this request, each one charged. */
  maxSearches: number;
}

/** A page a search found. */
export interface Source {
  url: string;
  title: string;
}

/** A page a search's answer cites, with what it quotes from it. */
export interface Quoted extends Source {
  /** The page's own words, each passage as the search gave it, in order, each once. */
  words: readonly string[];
}

export interface SearchAnswer {
  text: string;
  /** Every page the search found, each once, in the order found: what's checked, not the words. */
  sources: readonly Source[];
  /**
   * Every page the answer cites with the words it quotes from it, each page once, in the order
   * first cited; none where the provider's search quotes nothing (`WebSearch.quotes`).
   */
  quoted: readonly Quoted[];
  /** How many searches the provider ran, each one charged. */
  searches: number;
  model: string;
  usage?: Usage;
}

export interface TextAnswer {
  text: string;
  model: string;
  usage?: Usage;
}

export interface StructuredAnswer<T> {
  value: T;
  model: string;
  usage?: Usage;
}

export type StreamEvent =
  { type: 'text'; text: string } | { type: 'done'; model: string; usage?: Usage };
