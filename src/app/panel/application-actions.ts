import type { ReactNode } from 'react';
import type { FieldOption } from '../../page/snapshot/fields';
import type { Speech } from '../../ui/components/SayIt';
import type { Checked } from '../../writing/checked';
import type { NotQuite } from '../../writing/not-quite';
import type { Card } from './cards';
import type { FinishSends } from './finish-week';
import type { Use } from './linkedin-use';
import type { HandSent } from './hand-sent';
import type { TypedAnswer } from './typed-answers';
import type { OneTapAnswer } from './seen';
import type { Tapped } from './TapCard';
import type { Begun } from './three-taps';
import type { PartWords } from './why-here';
import type { Steps, Where } from '../../bank/entry';
import type { NoAiChoice } from '../../companies/no-ai-choice';

/** What the side panel beside an application page can do, each by the press that asks it. */
export interface ApplicationActions {
  onFill: () => void;
  /** Lets fillfree's agent apply on this page with the person's AI; left out where it can't. */
  onApply?: () => void;
  /**
   * Whether the agent's button has been pressed beside a form (`agentUsed`): the line under it
   * explains it until then. Left out, it always does.
   */
  agentUse?: Use | undefined;
  /** Looks at the page again. */
  onAgain: () => void;
  /** Opens the job's form in the tab, from a posting whose form is a page of its own. */
  onGoToForm?: () => void;
  /** Loads the page again, which clears whatever was typed into it. */
  onReload: () => void;
  /** Whether the page beside the panel holds anything they put in, which loading it again clears. */
  isTypedIn: () => Promise<boolean>;
  onAddResume: () => void;
  /** Puts the person's answer to a card into its field on the page. */
  onAnswer: (id: string, answer: string | FieldOption) => Promise<void>;
  /** Leaves a card's question to be answered on the page. */
  onSkip: (id: string) => void;
  /** Asks again every question that was left for the page. */
  onAskAgain: () => void;
  /** Opens a card's list on the page to read its choices. */
  onOpen: (id: string) => Promise<void>;
  /** Puts a file chosen on a card into the form's file input. */
  onAttach: (id: string, file: File) => Promise<void>;
  /** Ticks a card's box on the page, or the boxes named of its group. */
  onTick: (id: string, boxes?: readonly FieldOption[]) => Promise<void>;
  /** Unticks the tick gone back to, so its question is asked afresh. */
  onUntick: () => Promise<void>;
  /** Searches a card's box on the page, where it lists only what's typed into it. */
  onSearch: (id: string, words: string) => Promise<void>;
  /** Takes out of the page what fillfree's runs put in, where it's still as they left it. */
  onUndo: () => Promise<void>;
  /** Brings a field into view on the page and flashes its ring: whether it's there to show. */
  onShow: (id: string) => Promise<boolean>;
  /** Goes back to the last answer given on a card, to change it. */
  onChange: () => void;
  /** Keeps the answer gone back to as it is. */
  onKeep: () => void;
  /** Keeps a story told in three steps, and closes its card with an answer on its way from it. */
  onTellStory: (steps: Steps, where: Where | undefined) => void;
  /** Holds the story card as it is now, for when they're back from another tab. */
  onHoldStory: (begun: Begun) => void;
  /** Closes the story card with nothing told, for its question's own card to ask it. */
  onSkipStory: () => void;
  /** "I'll write the answer myself" on the story card, with what they'd said themselves. */
  onTypeStory: (steps: Steps | undefined, where: Where | undefined) => void;
  /** "Don't ask me for stories again" on the story card, with the same. */
  onTurnOffStory: (steps: Steps | undefined, where: Where | undefined) => Promise<void>;
  /** "Tell a story" or "Ask me a few questions" on a question's card: its capture card. */
  onTell: (id: string) => void;
  /** "Draft from my resume for now" on a question's card: its draft from the resume. */
  onResume: (id: string) => void;
  /** A tap on a question's one tap question: kept, then its draft or the next piece. */
  onAnswerOneTap: (id: string, answer: OneTapAnswer) => Promise<void>;
  /** "I'll type it myself" on a question's one tap question: the empty box in its place. */
  onTypeOneTap: (id: string) => void;
  /** Has their AI read an optional question as its card shows, for its taps. */
  onReadCard: (id: string) => void;
  /** "Write it" under a question's taps: its draft from what they tapped and typed. */
  onWriteTapped: (id: string, tapped: readonly string[], words: string) => void;
  /** "Change what I tapped" under that draft: the taps again, in its place. */
  onUntap: (id: string) => void;
  /** Writes the draft of a question the bank covers, as its card shows it or ahead of that. */
  onWriteDraft: (id: string, isAhead?: boolean) => void;
  /** "Use another story": the draft from the next story, with this one's box as they left it. */
  onSwapDraft: (id: string, words: string) => void;
  /** "Not quite me" on a question's draft their AI wrote, with the one reason they gave. */
  onNotQuite: (id: string, reason: NotQuite) => void;
  /** "Make it brief and positive" on a delicate question's card, with their words in its box. */
  onTone: (card: Card, words: string, signal: AbortSignal) => Promise<Checked | undefined>;
  /** Puts a question's draft into the form, as they left it. */
  onFillDraft: (id: string, words: string) => Promise<void>;
  /** The tap card's answer: into the form, then kept. */
  onUseTaps: (answer: {
    words: string;
    tapped: Tapped;
    line: string;
    drafted: string;
  }) => Promise<void>;
  /**
   * The why card's draft on their AI, where the card has one to write it (`byAi`): the words, or
   * nothing, and the card writes its own.
   */
  onWriteTaps: (
    tapped: Tapped,
    line: string,
    said: PartWords,
    signal: AbortSignal,
  ) => Promise<string | undefined>;
  /** They'd rather type the tap card's question themselves. */
  onTypeTaps: () => void;
  /**
   * The why card's press on its company's site, which asks the browser where needed, so it's
   * called straight from the press.
   */
  onReadSite: () => void;
  /** The why card's press on its web search for the company. */
  onSearchWeb: () => void;
  /** "Don't ask me this kind again" on the tap card. */
  onTurnOffTaps: () => Promise<void>;
  /**
   * "Keep it for every profile" under the last how-you-work answer kept (true), or "Keep it for
   * <name> only" once it is (false).
   */
  onShareKept: (every: boolean) => Promise<void>;
  /** "Keep it" on "Keep this as a story?". */
  onKeepOffer: () => Promise<void>;
  /** "No thanks" on "Keep this as a story?". */
  onDropOffer: () => void;
  /** "Write my own answers" or "Use my AI anyway" where the employer asks for no AI. */
  onChooseNoAi: (choice: NoAiChoice) => Promise<void>;
  /** "Change" by what they chose there. */
  onChangeNoAi: () => void;
  /**
   * Where the browser would hear the person, for saying a capture card's words rather than typing
   * them (SPEC 4.14's talking); left out where it can't.
   */
  speech?: Speech | undefined;
  /**
   * "Save this job", or that it's kept (SPEC 4.11), as a pill under the page's name or a link with
   * the ways back; left out where nothing can be saved.
   */
  saveJob?: (as: 'pill' | 'link') => ReactNode;
  /**
   * An application the person just sent by hand on this page (SPEC 4.11), said in the place of
   * the line that there's no form, with the way to it.
   */
  sentByHand?: HandSent | undefined;
  /**
   * The week on the finish card, and "I sent it" where the page's application hasn't gone
   * (DESIGN 7, "The finish"); left out where nothing keeps the applications.
   */
  sends?: FinishSends | undefined;
  /**
   * The answers typed on the page of the application sent by hand, offered to keep under the
   * line that it's kept (DESIGN 7, "Answers typed on the page"); left out where there's none.
   */
  typedOffer?:
    | {
        offers: readonly TypedAnswer[];
        onKeep: (chosen: readonly TypedAnswer[]) => Promise<void>;
        onDrop: () => void;
      }
    | undefined;
}
