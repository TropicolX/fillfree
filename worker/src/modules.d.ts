/* What the Worker imports besides code, by wrangler.jsonc's rules. */

/** A stylesheet, as its text. */
declare module '*.css' {
  const text: string;
  export default text;
}

/** A font file, as its bytes. */
declare module '*.woff2' {
  const bytes: ArrayBuffer;
  export default bytes;
}
