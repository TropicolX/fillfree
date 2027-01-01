/**
 * The items typed so far of the list `name` holds, in JSON whose end is still missing: each whole
 * one, in order, and not the one being typed. What the list holds is objects, as every answer's is.
 * One that isn't JSON ends it: whoever reads the whole answer turns that down, and says so.
 */
export function itemsSoFar(json: string, name: string): unknown[] {
  const opens = new RegExp(String.raw`"${name}"\s*:\s*\[`).exec(json);
  if (opens === null) return [];
  const items: unknown[] = [];
  let depth = 0;
  let start = 0;
  // A string is passed over whole, as it can have a bracket in it. One not closed yet ends it.
  const marks = /"(?:[^"\\]|\\.)*"|["{}[\]]/gsu;
  marks.lastIndex = opens.index + opens[0].length;
  for (let mark = marks.exec(json); mark !== null; mark = marks.exec(json)) {
    const [said] = mark;
    if (said === '"') break;
    if (said === '{' || said === '[') {
      if (depth === 0) start = mark.index;
      depth += 1;
    } else if (said === '}' || said === ']') {
      // The list's own end.
      if (depth === 0) break;
      depth -= 1;
      if (depth > 0) continue;
      try {
        items.push(JSON.parse(json.slice(start, marks.lastIndex)));
      } catch {
        break;
      }
    }
  }
  return items;
}
