import type { StreamEvent, TextAnswer } from '../provider';

/** A streamed answer read to its end, with its text so far told each time more of it comes. */
export async function asTyped(
  events: AsyncIterable<StreamEvent>,
  { model: asked, onText }: { model: string; onText?: ((soFar: string) => void) | undefined },
): Promise<TextAnswer> {
  let text = '';
  let end: Pick<TextAnswer, 'model' | 'usage'> = { model: asked };
  for await (const event of events) {
    if (event.type === 'text') {
      text += event.text;
      onText?.(text);
    } else {
      const { model, usage } = event;
      end = { model, ...(usage === undefined ? {} : { usage }) };
    }
  }
  return { text, ...end };
}
