import { describe, expect, it } from 'vitest';
import { asThey } from './they';

/* Somebody nobody called he or she (SPEC 2.4), on made-up sentences. */

const TOLD = 'A student I was helping told a passenger the wrong ramp.';

describe('somebody they never called he or she', () => {
  it('is “they”, with the verb it takes', () => {
    for (const [said, as] of [
      ['She told a passenger the wrong ramp.', 'They told a passenger the wrong ramp.'],
      [
        'I could see he was upset and he wasn’t sure.',
        'I could see they were upset and they weren’t sure.',
      ],
      ['She’s fine now, and she’s told them.', 'They’re fine now, and they’ve told them.'],
      ['He has a list and he doesn’t use it.', 'They have a list and they don’t use it.'],
      [
        'She really knows it, and she tries. He goes first.',
        'They really know it, and they try. They go first.',
      ],
      ['He always asks, and she just watches.', 'They always ask, and they just watch.'],
      ['I asked her what she’d said.', 'I asked them what they’d said.'],
      ['I asked her, then I took her list.', 'I asked them, then I took their list.'],
      ['It was her idea and I told her.', 'It was their idea and I told them.'],
      [
        'I gave him his list and he did it himself.',
        'I gave them their list and they did it themselves.',
      ],
      ['It was hers, and she did it herself.', 'It was theirs, and they did it themselves.'],
      ['Her list was wrong.', 'Their list was wrong.'],
      ['I let her know and she tried it.', 'I let them know and they tried it.'],
      ['I helped her find it, on her list.', 'I helped them find it, on their list.'],
      [
        'I gave her two days. I liked her two lists.',
        'I gave them two days. I liked their two lists.',
      ],
      ['I saw her open the gate by her open door.', 'I saw them open the gate by their open door.'],
      [
        'It was her first week and I asked her first.',
        'It was their first week and I asked them first.',
      ],
      ['I showed her around.', 'I showed them around.'],
      ['I took her aside, and left her alone.', 'I took them aside, and left them alone.'],
      ['I sat with her every day.', 'I sat with them every day.'],
      [
        'I saw her struggling, and heard her say it.',
        'I saw them struggling, and heard them say it.',
      ],
      [
        'I sat her next to me and thanked her afterwards.',
        'I sat them next to me and thanked them afterwards.',
      ],
      ['I liked her training.', 'I liked their training.'],
      [
        'I found her booking, and left her meeting early.',
        'I found their booking, and left their meeting early.',
      ],
      ['I gave her both lists, and gave her time.', 'I gave them both lists, and gave them time.'],
      [
        'I liked her feedback, and gave her feedback.',
        'I liked their feedback, and gave them feedback.',
      ],
      // One kind of apostrophe, whether there's a he in it or not, so what's in both still matches.
      ['It wasn\x27t late.', 'It wasn’t late.'],
      ['I asked her yesterday, and sat her down.', 'I asked them yesterday, and sat them down.'],
      ['I messaged her last night.', 'I messaged them last night.'],
      ['I thanked her very much.', 'I thanked them very much.'],
      ['I rang her last Friday.', 'I rang them last Friday.'],
      ['It was her last week.', 'It was their last week.'],
      ['I saw her last day at work.', 'I saw their last day at work.'],
      ['I told her people were waiting.', 'I told them people were waiting.'],
      ['I told her manager about it.', 'I told their manager about it.'],
      ['I sent her home. I liked her home.', 'I sent them home. I liked their home.'],
      [
        'The mistake was his, not mine. It was his.',
        'The mistake was theirs, not mine. It was theirs.',
      ],
      ['The mistake was his and I said so.', 'The mistake was theirs and I said so.'],
      ['She was new and still wasn’t sure.', 'They were new and still weren’t sure.'],
      ['She was new and wasn’t sure where to go.', 'They were new and weren’t sure where to go.'],
      ['She was upset and was about to leave.', 'They were upset and were about to leave.'],
      ['She was new to the team and was nervous.', 'They were new to the team and were nervous.'],
      ['She was nervous, but was fine after.', 'They were nervous, but were fine after.'],
      // Somebody or something else's verb is left as it is.
      ['She knew the ramp was wet, and was old.', 'They knew the ramp was wet, and was old.'],
      ['She knew the ramp was wet and was old.', 'They knew the ramp was wet and was old.'],
      ['She liked it and it was fine.', 'They liked it and it was fine.'],
      ['She\x27s fine and she wasn\x27t sure.', 'They’re fine and they weren’t sure.'],
      ['I helped her team with it.', 'I helped their team with it.'],
      ['I told her everything, quietly.', 'I told them everything, quietly.'],
      ['I was annoyed and so was she.', 'I was annoyed and so were they.'],
      [
        'He as well as I knew. He lies, and he tries.',
        'They as well as I knew. They lie, and they try.',
      ],
    ] as const)
      expect(asThey(said, TOLD), said).toBe(as);
  });

  it('is left as they said it where they did, one and not the other', () => {
    expect(asThey('She told him her idea.', 'My sister had an idea.')).toBe(
      'She told them her idea.',
    );
    expect(asThey('He took his list.', 'A guy had a list.')).toBe('He took his list.');
    expect(asThey('She took it.', 'She took it.')).toBe('She took it.');
  });

  it('is nothing in words that only have one inside', () => {
    const plain = 'There were others there, and the shed was here. This is where he';
    expect(asThey('There were others there, and the shed was here.', TOLD)).toBe(
      'There were others there, and the shed was here.',
    );
    expect(asThey(plain, TOLD)).toBe(
      'There were others there, and the shed was here. This is where they',
    );
  });
});
