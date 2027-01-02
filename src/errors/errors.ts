/**
 * Every error fillfree shows (DESIGN.md section 7, SPEC 4.15): its code, its cause, and its words.
 *
 * An error is fillfree, the person's AI, a site or the browser not doing what fillfree meant it to.
 * A line asking them to change what they typed, a pause that's working, and a record of what
 * happened aren't errors, and have no code.
 *
 * A code is "E" and three digits, and its hundred says where the cause is: E1 fillfree's own data
 * on this device, and E7 more of it, E2 their AI, E3 the page and the run, E4 files, E5 the browser
 * and the device, E6 job boards and other sites. One code is one cause shown in one way: the same
 * words for the same cause share it. A code is never given to another error, and stays when its
 * words change.
 */
export interface ErrorEntry {
  readonly code: string;
  /** Set where something wasn’t written to this device, which a full disk can be the reason for. */
  readonly saves?: true;
  /** What went wrong, for whoever reads a report with this code. */
  readonly cause: string;
  /** What the person reads. */
  readonly words: string;
}

export const ERRORS = {
  storySaved: {
    code: 'E101',
    saves: true,
    cause: 'A change to a story, from its editor or one of its switches, wasn’t saved.',
    words: 'fillfree couldn’t save that. Try again.',
  },
  storyDeleted: {
    code: 'E102',
    saves: true,
    cause: 'A story wasn’t deleted.',
    words: 'fillfree couldn’t delete it. Try again.',
  },
  storiesMerged: {
    code: 'E103',
    saves: true,
    cause: 'Two stories weren’t merged into one.',
    words: 'fillfree couldn’t merge them. Try again.',
  },
  mergeUndone: {
    code: 'E104',
    saves: true,
    cause: 'Undoing a merge didn’t put the two stories back.',
    words: 'fillfree couldn’t put the stories back. Try again.',
  },
  deleteUndone: {
    code: 'E105',
    saves: true,
    cause: 'Undoing a delete didn’t put the story back.',
    words: 'fillfree couldn’t put the story back. Try again.',
  },
  storyKept: {
    code: 'E106',
    saves: true,
    cause:
      'A story wasn’t kept: one added a step at a time, from one of the ways to add them, or one offered from what the person wrote on a form.',
    words: 'fillfree couldn’t keep it. Try again.',
  },
  usesRead: {
    code: 'E107',
    cause: 'The applications a story was used in couldn’t be read.',
    words: 'fillfree couldn’t read where it was used. Reload the page to try again.',
  },
  settingsRead: {
    code: 'E108',
    cause:
      'The choices in Settings’ Applying for you, How fillfree writes as you, Job board, Reminders, Calendars, or Questions fillfree leaves to you, couldn’t be read.',
    words: 'fillfree couldn’t read these settings. Reload the page to try again.',
  },
  settingSaved: {
    code: 'E109',
    saves: true,
    cause:
      'A change made in Settings wasn’t saved: a choice, an employer added to the job feed or taken off it, a kind of question asked about again, reminders turned on or off, a calendar added, removed or put back, or setup put away in the side panel or brought back.',
    words: 'That didn’t save. Try again.',
  },
  feedRead: {
    code: 'E110',
    cause: 'The employers in the job feed couldn’t be read.',
    words: 'fillfree couldn’t read your job feed. Reload the page to try again.',
  },
  draftsForgotten: {
    code: 'E111',
    saves: true,
    cause: 'The drafts the person changed, which their AI is shown as examples, weren’t forgotten.',
    words: 'fillfree couldn’t forget them. Try again.',
  },
  draftsPutBack: {
    code: 'E112',
    saves: true,
    cause: 'Undoing “Forget them” didn’t put the changed drafts back.',
    words: 'fillfree couldn’t put them back. Try again.',
  },
  usageRead: {
    code: 'E113',
    cause: 'Settings’ Usage list couldn’t be read.',
    words: 'fillfree couldn’t read the list. Reload the page to try again.',
  },
  aiRead: {
    code: 'E114',
    cause: 'The AIs connected, or which one is in use, couldn’t be read.',
    words: 'fillfree couldn’t read your AI. Reload the page to try again.',
  },
  aiSwitched: {
    code: 'E115',
    saves: true,
    cause: 'The AI chosen with “Use this one” wasn’t saved as the one in use.',
    words: 'fillfree couldn’t switch. Try again.',
  },
  aiRemoved: {
    code: 'E116',
    saves: true,
    cause: 'Removing an AI, and deleting its key where it has one, didn’t finish.',
    words: 'fillfree couldn’t remove it. Try again.',
  },
  signOutFinished: {
    code: 'E117',
    saves: true,
    cause:
      'Signing out of a ChatGPT plan didn’t finish: the sign-out may have gone through, with forgetting the plan left to do.',
    words: 'fillfree couldn’t finish signing out. Try again.',
  },
  dataLeft: {
    code: 'E118',
    cause: 'Deleting everything fillfree keeps left some of it, listed in the dialog.',
    words:
      'Try again. If it still can’t, removing fillfree from your browser deletes what it keeps there.',
  },
  whyKept: {
    code: 'E119',
    saves: true,
    cause:
      'An answer given on one of the side panel’s cards, a resume attached there, or the why written on setup’s practice form went into the form, but wasn’t saved for later forms.',
    words: 'It’s in the form, but fillfree couldn’t save it for next time.',
  },
  pieceUnkept: {
    code: 'E120',
    saves: true,
    cause: 'A piece answered on a one tap question couldn’t be saved to the entry it fills in.',
    words: 'fillfree couldn’t keep your answer. Try again.',
  },
  carryOnUnkept: {
    code: 'E121',
    saves: true,
    cause:
      'Carrying a paused application on, from its row, couldn’t be saved to the queue; or, from “Allow it”, the browser couldn’t be asked first.',
    words: 'Couldn’t carry it on. Try again.',
  },
  sentUnkept: {
    code: 'E122',
    saves: true,
    cause:
      'Marking an application as sent by the person couldn’t be saved: a queued one, to the tracker or the queue, or the one open beside the side panel.',
    words: 'Couldn’t mark it sent. Try again.',
  },
  skipUnkept: {
    code: 'E123',
    saves: true,
    cause:
      'Skipping a queued application couldn’t be saved to the queue, from “Skip it” or after a no from “Allow it”.',
    words: 'Couldn’t skip it. Try again.',
  },
  noAiChoiceUnkept: {
    code: 'E124',
    saves: true,
    cause:
      'A choice for an employer that asks for no AI couldn’t be saved: for the company, or on the queued application.',
    words: 'Couldn’t keep your choice. Try again.',
  },
  jobsUnread: {
    code: 'E125',
    cause: 'The Jobs page couldn’t read the jobs fillfree keeps on this device.',
    words: 'fillfree couldn’t read your jobs. Reload the page to try again.',
  },
  queueAddUnkept: {
    code: 'E126',
    saves: true,
    cause: 'A job couldn’t be added to the queue from its row on the Jobs page.',
    words: 'Couldn’t add it. Try again.',
  },
  profileUnsaved: {
    code: 'E127',
    saves: true,
    cause:
      'A change made in place to the profile, on setup’s “check your profile” or the Profiles page, wasn’t saved.',
    words: 'fillfree couldn’t save that to your profile. Try again.',
  },
  profileUnread: {
    code: 'E128',
    cause:
      'The Profiles page couldn’t read the profile in use, the list of profiles, or the resume summary; or setup’s “check your profile”, its practice form or the side panel couldn’t read the profile in use.',
    words: 'fillfree couldn’t read your profile. Reload the page to try again.',
  },
  profileUnused: {
    code: 'E129',
    saves: true,
    cause:
      'The profile forms get wasn’t changed, from “Use this one instead” on the Profiles page.',
    words: 'fillfree couldn’t change which profile forms get. Try again.',
  },
  profileUnopened: {
    code: 'E130',
    cause: 'A profile chosen on the Profiles page couldn’t be read.',
    words: 'fillfree couldn’t read that profile. Try again.',
  },
  profileUnrenamed: {
    code: 'E131',
    saves: true,
    cause: 'A profile’s new name, from "Rename profile", couldn’t be saved.',
    words: 'fillfree couldn’t rename the profile. Try again.',
  },
  profileUndeleted: {
    code: 'E132',
    saves: true,
    cause: 'A profile deleted on the Profiles page couldn’t be taken out.',
    words: 'fillfree couldn’t delete the profile. Try again.',
  },
  profileUnrestored: {
    code: 'E133',
    saves: true,
    cause: 'Undoing a profile’s delete didn’t put it back.',
    words: 'fillfree couldn’t put the profile back. Try again.',
  },
  profileUnmade: {
    code: 'E134',
    saves: true,
    cause: 'A profile from "New profile" couldn’t be made.',
    words: 'fillfree couldn’t make the profile. Try again.',
  },
  searchUnsaved: {
    code: 'E135',
    saves: true,
    cause: 'A search from "Save this search", on the Jobs page, couldn’t be kept.',
    words: 'fillfree couldn’t save the search. Try again.',
  },
  searchUnremoved: {
    code: 'E136',
    saves: true,
    cause: 'A saved search removed on the Jobs page couldn’t be taken out.',
    words: 'fillfree couldn’t remove the search. Try again.',
  },
  searchUnrestored: {
    code: 'E137',
    saves: true,
    cause: 'Undoing a saved search’s removal didn’t put it back.',
    words: 'fillfree couldn’t put the search back. Try again.',
  },
  postingUnread: {
    code: 'E138',
    cause: 'A job’s posting, kept on the device, couldn’t be read for its detail on the Jobs page.',
    words: 'fillfree couldn’t read this job’s posting. Reload the page to try again.',
  },
  resumeUnshown: {
    code: 'E139',
    cause:
      'The Documents page couldn’t read the profile in use or the typeface its resume is set in, or couldn’t set it in the template chosen.',
    words: 'fillfree couldn’t show your resume. Reload the page to try again.',
  },
  resumeUnsaved: {
    code: 'E140',
    cause: 'A resume’s PDF, from "Download PDF" on the Documents page, couldn’t be made or saved.',
    words: 'fillfree couldn’t make the PDF. Try again.',
  },
  resumeUnopened: {
    code: 'E141',
    cause: 'A profile chosen on the Documents page couldn’t be read.',
    words: 'fillfree couldn’t show that profile’s resume. Try again.',
  },
  resumeWordUnsaved: {
    code: 'E143',
    cause:
      'A resume’s Word file, from "Download Word" on the Documents page, couldn’t be made or saved.',
    words: 'fillfree couldn’t make the Word file. Try again.',
  },
  templateUnkept: {
    code: 'E142',
    saves: true,
    cause: 'A template chosen on the Documents page couldn’t be kept, so the one before it stays.',
    words: 'fillfree couldn’t change your template. Try again.',
  },
  tailoringUnkept: {
    code: 'E144',
    saves: true,
    cause:
      'A change switched on or off on the Documents page for a job couldn’t be kept, so it’s as pressed only until the page is left.',
    words: 'fillfree couldn’t keep that choice for next time. It holds until you leave this page.',
  },
  tailoringUnshown: {
    code: 'E145',
    cause:
      'The Documents page for a job couldn’t read the job, the profile, the typefaces or the tailoring kept for them.',
    words: 'fillfree couldn’t show this job’s resume. Reload the page to try again.',
  },
  letterUnshown: {
    code: 'E146',
    cause:
      'The cover letter page for a job couldn’t read the job, the profile, its posting or the letter kept for them.',
    words: 'fillfree couldn’t show this job’s cover letter. Reload the page to try again.',
  },
  letterUnkept: {
    code: 'E147',
    saves: true,
    cause:
      'Words typed in a cover letter couldn’t be kept, so they hold only until the page is left.',
    words: 'fillfree couldn’t keep your letter’s last words. They hold until you leave this page.',
  },
  letterUnopened: {
    code: 'E148',
    cause: 'A profile chosen on a job’s cover letter page, or its letter, couldn’t be read.',
    words: 'fillfree couldn’t show that profile’s letter. Try again.',
  },
  letterUnrestored: {
    code: 'E149',
    saves: true,
    cause: 'Undo couldn’t keep a cover letter as it was before it was written again.',
    words: 'fillfree couldn’t keep your letter as it was. It holds until you leave this page.',
  },
  letterUnsaved: {
    code: 'E150',
    cause: 'A cover letter’s PDF, from "Download PDF" on its page, couldn’t be made or saved.',
    words: 'fillfree couldn’t make your letter’s PDF. Try again.',
  },
  letterWordUnsaved: {
    code: 'E151',
    cause:
      'A cover letter’s Word file, from "Download Word" on its page, couldn’t be made or saved.',
    words: 'fillfree couldn’t make your letter’s Word file. Try again.',
  },
  letterUnset: {
    code: 'E152',
    cause: 'A cover letter couldn’t be set in the template chosen, to show it as it prints.',
    words: 'fillfree couldn’t show your letter as it prints. Reload the page to try again.',
  },
  applicationsUnread: {
    code: 'E153',
    cause: 'The tracker’s records of their applications couldn’t be read, to show its board.',
    words: 'fillfree couldn’t read your applications. Reload the page to try again.',
  },
  moveUnkept: {
    code: 'E154',
    saves: true,
    cause: 'A move on the tracker’s board couldn’t be kept, so the application stays where it was.',
    words: 'fillfree couldn’t move it. Try again.',
  },
  moveUndone: {
    code: 'E155',
    saves: true,
    cause: 'Undoing a move on the tracker’s board didn’t put the application back.',
    words: 'fillfree couldn’t put it back. Try again.',
  },
  applicationUnread: {
    code: 'E156',
    cause: 'The tracker’s record of one application couldn’t be read, to show its page.',
    words: 'fillfree couldn’t read this application. Reload the page to try again.',
  },
  applicationUnsaved: {
    code: 'E157',
    saves: true,
    cause: 'What was written in an application’s notes, on its page, wasn’t saved.',
    words: 'fillfree couldn’t save your notes. Try again.',
  },
  stepUnsaved: {
    code: 'E158',
    saves: true,
    cause: 'A next step on an application’s page wasn’t added, changed, ticked or unticked.',
    words: 'fillfree couldn’t save that step. Try again.',
  },
  stepUndeleted: {
    code: 'E159',
    saves: true,
    cause: 'A next step on an application’s page wasn’t deleted, so it stays.',
    words: 'fillfree couldn’t delete that step. Try again.',
  },
  stepUnreturned: {
    code: 'E160',
    saves: true,
    cause: 'Undoing a next step’s deletion, on an application’s page, didn’t put it back.',
    words: 'fillfree couldn’t put that step back. Try again.',
  },
  contactUnsaved: {
    code: 'E161',
    saves: true,
    cause: 'A contact on an application’s page wasn’t added or changed.',
    words: 'fillfree couldn’t save that contact. Try again.',
  },
  contactUndeleted: {
    code: 'E162',
    saves: true,
    cause: 'A contact on an application’s page wasn’t deleted, so it stays.',
    words: 'fillfree couldn’t delete that contact. Try again.',
  },
  contactUnreturned: {
    code: 'E163',
    saves: true,
    cause: 'Undoing a contact’s deletion, on an application’s page, didn’t put it back.',
    words: 'fillfree couldn’t put that contact back. Try again.',
  },
  jobUnsaved: {
    code: 'E164',
    saves: true,
    cause:
      '“Save this job” was pressed in the side panel, and the job the page’s script read wasn’t kept on this device.',
    words: 'fillfree couldn’t save this job. Try again.',
  },
  whyUnkept: {
    code: 'E165',
    saves: true,
    cause:
      'What drew them to a job, tapped or written in the side panel as it was saved, wasn’t kept on its application: the database refused it, or the application was gone.',
    words: 'fillfree couldn’t keep what drew you to it. Its form will ask you again.',
  },
  goalUnsaved: {
    code: 'E166',
    saves: true,
    cause: 'The weekly goal on the Applications page wasn’t set, changed or removed.',
    words: 'fillfree couldn’t save your goal. Try again.',
  },
  addUnkept: {
    code: 'E167',
    saves: true,
    cause: 'An application added by hand on the Applications page couldn’t be kept.',
    words: 'fillfree couldn’t add it. Try again.',
  },
  addUndone: {
    code: 'E168',
    saves: true,
    cause: 'Undoing an application added by hand didn’t take it off the board.',
    words: 'fillfree couldn’t undo adding it. Try again.',
  },
  importUnkept: {
    code: 'E169',
    saves: true,
    cause: 'The applications from a CSV couldn’t be kept, so none of them was added.',
    words: 'fillfree couldn’t import them. Try again.',
  },
  importUndone: {
    code: 'E170',
    saves: true,
    cause: 'Undoing an import didn’t take its applications off the board.',
    words: 'fillfree couldn’t undo the import. Try again.',
  },
  noteUnready: {
    code: 'E171',
    cause:
      '“Write to them” was pressed on a contact on an application’s page, and the application, the profile in use or the bank couldn’t be read to say what writing the note would be. Nothing was sent.',
    words: 'fillfree couldn’t get the note ready. Try again.',
  },
  noteNotCopied: {
    code: 'E172',
    cause:
      '“Copy message” was pressed under a note written to a contact, and the browser wouldn’t put the message on the clipboard. Nothing was sent.',
    words: 'fillfree couldn’t copy it. Select the message and copy it yourself.',
  },
  interviewsUnread: {
    code: 'E173',
    cause:
      'The interviews found in their calendars, or the applications they’re on, couldn’t be read, to show the Interviews page.',
    words: 'fillfree couldn’t read your interviews. Reload the page to try again.',
  },
  interviewUndismissed: {
    code: 'E174',
    saves: true,
    cause:
      '“Not an interview” was pressed on an event under “Not on your board”, on the Interviews page, and it wasn’t kept as dismissed, so it stays.',
    words: 'fillfree couldn’t dismiss it. Try again.',
  },
  interviewUnreturned: {
    code: 'E175',
    saves: true,
    cause:
      'Undoing “Not an interview”, on the Interviews page, didn’t put the event back under “Not on your board”.',
    words: 'fillfree couldn’t put that event back. Try again.',
  },
  interviewUnplaced: {
    code: 'E176',
    saves: true,
    cause:
      'An application was chosen in “Which application?” on an event under “Not on your board”, on the Interviews page, and it wasn’t put on it, so it stays.',
    words: 'fillfree couldn’t add it to that application. Try again.',
  },
  interviewStillPlaced: {
    code: 'E177',
    saves: true,
    cause:
      'Undoing an event put on an application, on the Interviews page, didn’t take it off, so it stays on that application.',
    words: 'fillfree couldn’t take it off that application. Try again.',
  },
  interviewUnmoved: {
    code: 'E178',
    saves: true,
    cause:
      'Another application was chosen in “Change application” on an interview on the Interviews page, and it wasn’t moved to it, so it stays where it was.',
    words: 'fillfree couldn’t move it to that application. Try again.',
  },
  interviewNotMovedBack: {
    code: 'E179',
    saves: true,
    cause:
      'Undoing an interview’s move to another application, on the Interviews page, didn’t put it back on the one it was on.',
    words: 'fillfree couldn’t move it back. Try again.',
  },
  interviewUnadded: {
    code: 'E194',
    saves: true,
    cause:
      '“Add interview” was pressed in “Add an interview”, and the interview, or the application added with it, wasn’t kept, so the dialog stays open with what was given.',
    words: 'fillfree couldn’t add that interview. Try again.',
  },
  interviewStillAdded: {
    code: 'E195',
    saves: true,
    cause:
      'Undoing an interview added by hand didn’t take it off, or not the application added with it.',
    words: 'fillfree couldn’t undo adding that interview. Try again.',
  },
  interviewUnsaved: {
    code: 'E196',
    saves: true,
    cause:
      '“Save” was pressed in “Edit the interview”, and what was changed wasn’t kept, so the dialog stays open with it.',
    words: 'fillfree couldn’t save that interview. Try again.',
  },
  interviewUndeleted: {
    code: 'E197',
    saves: true,
    cause: 'An interview added by hand wasn’t deleted, so it stays on the Interviews page.',
    words: 'fillfree couldn’t delete that interview. Try again.',
  },
  interviewStillDeleted: {
    code: 'E198',
    saves: true,
    cause:
      'Undoing the delete of an interview added by hand didn’t put it back, or its application was gone.',
    words: 'fillfree couldn’t put that interview back. Try again.',
  },
  storiesUnread: {
    code: 'E199',
    cause: 'The Stories page couldn’t read the stories kept.',
    words: 'fillfree couldn’t read your stories. Reload the page to try again.',
  },
  queueUnread: {
    code: 'E700',
    cause: 'The Applications page couldn’t read the applications fillfree is making.',
    words: 'fillfree couldn’t read your queue. Reload the page to try again.',
  },
  queueUnstarted: {
    code: 'E701',
    saves: true,
    cause: '“Start applying” didn’t turn the queue on.',
    words: 'fillfree couldn’t start. Try again.',
  },
  queueUnstopped: {
    code: 'E702',
    saves: true,
    cause: '“Stop” didn’t turn the queue off, so it may go on.',
    words:
      'fillfree couldn’t stop. Try again, and close the window it’s applying in to stop it there.',
  },
  goalUnread: {
    code: 'E703',
    cause: 'The weekly goal couldn’t be read, for the Applications page’s head.',
    words: 'fillfree couldn’t read your weekly goal. Reload the page to try again.',
  },
  allowanceUnread: {
    code: 'E704',
    cause: 'What’s left of today’s free allowance couldn’t be read, beside “Start applying”.',
    words: 'fillfree couldn’t read what’s left of today’s free allowance. You can still start.',
  },
  pageBroke: {
    code: 'E705',
    cause: 'One of fillfree’s own pages failed as it was drawn.',
    words: 'fillfree stopped working here. Reload the page to try again.',
  },
  pageUnloaded: {
    code: 'E706',
    cause: 'The code of a page that’s loaded as it’s opened, such as Documents, didn’t load.',
    words: 'This page didn’t load. Reload the page to try again.',
  },
  madeUnread: {
    code: 'E707',
    cause: 'A job’s page couldn’t read the resume tailored to it, or its cover letter.',
    words: 'fillfree couldn’t read what’s made for this job. Reload the page to try again.',
  },
  closerReadUnread: {
    code: 'E708',
    cause: 'A job’s page couldn’t tell whether an AI has read it, or can.',
    words: 'fillfree couldn’t look for your AI’s read of this job. Reload the page to try again.',
  },
  forJobsUnread: {
    code: 'E709',
    cause: 'The Documents page couldn’t read the jobs with a resume or a letter of their own.',
    words:
      'fillfree couldn’t read the resumes and letters made for a job. Reload the page to try again.',
  },
  answersUnread: {
    code: 'E710',
    cause: 'Settings’ Saved answers couldn’t count which are answered.',
    words: 'fillfree couldn’t count your saved answers. Reload the page to try again.',
  },
  answerUnsaved: {
    code: 'E711',
    saves: true,
    cause:
      'An answer picked on setup’s “answer once”, or on a question asked before the queue starts, wasn’t saved.',
    words: 'Not saved. Try again.',
  },
  asksUnread: {
    code: 'E712',
    cause:
      'What the waiting applications ask only the person couldn’t be read, before the queue starts.',
    words:
      'fillfree couldn’t read what these forms ask you. You can still start, and it asks as it goes.',
  },
  storyUnkeptHere: {
    code: 'E713',
    saves: true,
    cause: 'A story told on the side panel’s story card wasn’t kept in the answer bank.',
    words:
      'fillfree couldn’t keep that story for next time. Your words are still here for this answer.',
  },
  stillAsked: {
    code: 'E714',
    saves: true,
    cause: '“Don’t ask me this kind again” on a card wasn’t kept.',
    words: 'fillfree couldn’t save that, so it’ll ask again. Try again.',
  },
  noAiChoiceForgotten: {
    code: 'E715',
    saves: true,
    cause:
      'What was chosen for an employer that asks for no AI holds for the application open, but wasn’t kept for the company.',
    words:
      'That’s set for this application. fillfree couldn’t save it for this company’s next one.',
  },
  lineUnremoved: {
    code: 'E716',
    saves: true,
    cause:
      'A line wasn’t taken out of the profile, on setup’s “check your profile” or the Profiles page.',
    words: 'fillfree couldn’t remove that line. Try again.',
  },
  lineUnreturned: {
    code: 'E717',
    saves: true,
    cause: 'Undoing the removal of a line of the profile didn’t put it back.',
    words: 'fillfree couldn’t put that line back. Try again.',
  },
  boardNoRoom: {
    code: 'E719',
    cause:
      'The job board’s files were had, and the computer had no room to keep them: its disk is full.',
    words:
      'This computer has no room for these jobs. Choose fewer countries, or delete some files you don’t need.',
  },
  aiUnkept: {
    code: 'E721',
    saves: true,
    cause:
      'An AI was signed in to, or had answered, and the computer couldn’t keep its key, its sign-in or its place among the person’s.',
    words: 'fillfree couldn’t save your AI. Try again.',
  },
  roomUnmade: {
    code: 'E720',
    cause:
      '“Clear those jobs” was pressed as the computer had no room, and the jobs fillfree keeps couldn’t be deleted.',
    words: 'fillfree couldn’t clear them. Delete some files you don’t need, then try again.',
  },
  storyUnheard: {
    code: 'E718',
    cause:
      'Looking for the stories in something pasted, or for what a story told says, failed on the Stories page.',
    words: 'fillfree couldn’t read that. Try again.',
  },
  draftNotTheirs: {
    code: 'E231',
    cause:
      'The AI asked to write a card’s draft failed, took too long, or wrote one that didn’t pass the checks, so the card wrote it from the taps.',
    words:
      'Your AI couldn’t write this one. It’s from your taps, so change anything before you use it.',
  },
  interviewReadyUnsaved: {
    code: 'E180',
    saves: true,
    cause:
      'A step of an interview’s “Get ready” was ticked or unticked and that wasn’t kept, so its box stays as it was.',
    words: 'fillfree couldn’t save your checklist. Try again.',
  },
  interviewStepUnadded: {
    code: 'E181',
    saves: true,
    cause:
      'A step of their own added to an interview’s “Get ready” wasn’t kept, so its words were put back in “Add a step”.',
    words: 'fillfree couldn’t add your step. Try again.',
  },
  interviewStepUnchanged: {
    code: 'E182',
    saves: true,
    cause:
      'A step of their own in an interview’s “Get ready” was edited and the change wasn’t kept, so its edit opened again with what was written.',
    words: 'fillfree couldn’t change your step. Try again.',
  },
  interviewStepUndeleted: {
    code: 'E183',
    saves: true,
    cause:
      'Deleting a step of their own in an interview’s “Get ready” wasn’t kept, so it stays in the list.',
    words: 'fillfree couldn’t delete your step. Try again.',
  },
  interviewStepUnreturned: {
    code: 'E184',
    saves: true,
    cause:
      'Undoing the delete of a step of their own in an interview’s “Get ready” didn’t put it back.',
    words: 'fillfree couldn’t put your step back. Try again.',
  },
  interviewWentUnsaved: {
    code: 'E185',
    saves: true,
    cause:
      'How an interview went was chosen in “How did it go?” and that wasn’t kept, so its choice stays as it was.',
    words: 'fillfree couldn’t save how it went. Try again.',
  },
  interviewRememberUnsaved: {
    code: 'E186',
    saves: true,
    cause:
      'What they wrote in an interview’s “What to remember” wasn’t kept, so it stays in the box and is tried again as they leave it.',
    words: 'fillfree couldn’t save what to remember. Try again.',
  },
  queueRemoveUnkept: {
    code: 'E189',
    saves: true,
    cause:
      'A job couldn’t be taken out of the queue, from “Remove from queue”, or from “Undo” as it was added.',
    words: 'fillfree couldn’t take that out of your queue. Try again.',
  },
  queueUnreturned: {
    code: 'E190',
    saves: true,
    cause: 'Undoing a job’s removal from the queue didn’t put it back.',
    words: 'fillfree couldn’t put that back in your queue. Try again.',
  },
  applicationUndeleted: {
    code: 'E191',
    saves: true,
    cause: 'An application wasn’t deleted, from its own page, so it stays.',
    words: 'fillfree couldn’t delete that application. Try again.',
  },
  applicationUnreturned: {
    code: 'E192',
    saves: true,
    cause: 'Undoing the delete of an application didn’t put it back on the board.',
    words: 'fillfree couldn’t put that application back. Try again.',
  },
  saveNotUndone: {
    code: 'E193',
    saves: true,
    cause:
      'Undoing a save, on the job just saved from the side panel, didn’t take the job off, so it stays saved.',
    words: 'fillfree couldn’t undo that save. Try again.',
  },
  sharedUnchanged: {
    code: 'E188',
    saves: true,
    cause:
      'A how-you-work answer kept in the side panel for one profile was to be kept for every profile, or for that one again, and the change wasn’t saved, so it stays as it was.',
    words: 'fillfree couldn’t change which profiles get your answer. Try again.',
  },
  signOutUnconfirmed: {
    code: 'E220',
    cause: 'OpenAI didn’t confirm a ChatGPT sign-out. fillfree forgot the sign-in all the same.',
    words:
      'fillfree has forgotten your ChatGPT sign-in, but OpenAI didn’t confirm the sign-out. To be sure, end the session in your ChatGPT settings too.',
  },
  searchFailed: {
    code: 'E228',
    cause:
      'A web search for the company on the person’s AI failed: the search, or the request for the hooks in what it found.',
    words: 'The search didn’t work.',
  },
  draftUnwritten: {
    code: 'E229',
    cause:
      'A draft for a question’s card wasn’t written: the request to their AI failed, or what came back couldn’t be used.',
    words: 'Your AI didn’t answer. Write it in the box, or try again.',
  },
  toneUnanswered: {
    code: 'E230',
    cause:
      'Their AI was asked to make an answer to a delicate question brief and positive, and the request failed.',
    words: 'Your AI didn’t answer, so your words are as you wrote them.',
  },
  pageUnread: {
    code: 'E301',
    cause:
      'The side panel looked at an application page, and the page’s script answered with an error, or with something it couldn’t use.',
    words: 'fillfree couldn’t read this page.',
  },
  answerRefused: {
    code: 'E302',
    cause: 'An answer given on a card was put into its field, and the page didn’t keep it.',
    words: 'The page didn’t take that answer. Answer it on the page itself.',
  },
  fileUnattached: {
    code: 'E304',
    cause: 'A file given on a card was put into its file field, and the page didn’t take it.',
    words: 'The page didn’t take that file. Attach it on the page itself.',
  },
  changeRefused: {
    code: 'E305',
    cause:
      'An answer gone back to and changed on its card wasn’t taken by the page, so the first answer stayed.',
    words:
      'The page didn’t take that change, so what you answered first is still there. Change it on the page itself.',
  },
  fillRefused: {
    code: 'E306',
    cause:
      'A field a run filled from the profile or saved answers wasn’t holding it when the run ended: the page didn’t take it.',
    words: 'fillfree couldn’t fill this one.',
  },
  runStopped: {
    code: 'E308',
    cause:
      'The agent’s run failed on an error that wasn’t its AI’s: a tab gone, storage, the page’s script, or fillfree’s own code.',
    words: 'fillfree couldn’t carry on here, so it stopped. Try again.',
  },
  jobUnfound: {
    code: 'E309',
    cause:
      '“Save this job” was pressed in the side panel, and nothing on the page beside it read as a job: no posting data, no heading and no main text. Nothing was kept.',
    words: 'fillfree couldn’t find a job on this page.',
  },
  jobUnread: {
    code: 'E310',
    cause:
      '“Save this job” was pressed in the side panel, and the page’s script didn’t answer, or answered with an error or with something it couldn’t use. Nothing was kept.',
    words: 'fillfree couldn’t read this page. Reload it and try again.',
  },
  personUnfound: {
    code: 'E311',
    cause:
      '“Add to an application”, or “Add them” with one application, was pressed in the side panel beside someone’s LinkedIn page, and nothing on it read as a person: no name in its main part. Nothing was kept.',
    words: 'fillfree couldn’t find a name on this page.',
  },
  personUnread: {
    code: 'E312',
    cause:
      '“Add to an application”, or “Add them” with one application, was pressed in the side panel beside someone’s LinkedIn page, and the page’s script didn’t answer, or answered with an error or with something it couldn’t use. Nothing was kept.',
    words: 'fillfree couldn’t read this person’s page. Reload it and try again.',
  },
  personUnkept: {
    code: 'E313',
    saves: true,
    cause:
      '“Add them” was pressed in the side panel beside someone’s LinkedIn page, and they weren’t kept as a contact on the application chosen: the database refused it, or the application was gone.',
    words: 'fillfree couldn’t add them. Try again.',
  },
  personUnlisted: {
    code: 'E314',
    cause:
      '“Add to an application”, or “Add them” with one application, was pressed in the side panel beside someone’s LinkedIn page, and the applications to choose from couldn’t be read on this device. Nothing was kept.',
    words: 'fillfree couldn’t read your applications. Try again.',
  },
  personNotOff: {
    code: 'E316',
    saves: true,
    cause:
      '“Undo” was pressed in the side panel on someone just added from their LinkedIn page, and the database didn’t take the contact off the application, so they stay on it.',
    words: 'fillfree couldn’t take them off. Try again.',
  },
  siteUnasked: {
    code: 'E315',
    cause:
      '“Allow this site” was pressed in the side panel beside a form on a site fillfree may not use yet, and the browser’s ask failed with an error, not an answer. Nothing was read.',
    words: 'fillfree couldn’t ask your browser about this site. Try again.',
  },
  companyUnasked: {
    code: 'E317',
    cause:
      '“Look for them” was pressed on the Jobs page, for a company’s jobs, and none of the job boards could be asked: there’s no connection, or each took too long.',
    words: 'The job boards couldn’t be reached. Check your connection, then try again.',
  },
  companyUnkept: {
    code: 'E318',
    saves: true,
    cause:
      '“Look for them” was pressed on the Jobs page, and the company’s job board was found, but it couldn’t be put among the ones fillfree reads: the database refused it, or there are 500 already.',
    words: 'fillfree found its job board but couldn’t add it. Try again.',
  },
  companySiteUnread: {
    code: 'E319',
    cause:
      '“Look there” was pressed on the Jobs page beside a company’s own site, which the browser lets fillfree use, and neither the page given nor the site’s front page came: there’s no connection, the address is wrong, or the site refused.',
    words: 'That site couldn’t be read. Check the address and your connection, then try again.',
  },
  backupRead: {
    code: 'E401',
    saves: true,
    cause: 'A backup chosen to restore couldn’t be read, or restoring it failed.',
    words: 'That backup couldn’t be read, so nothing changed.',
  },
  pdfUnopened: {
    code: 'E403',
    cause: 'A PDF chosen as the resume wouldn’t open: damaged, or a page in it broken.',
    words: 'fillfree couldn’t open that PDF. It may be damaged.',
  },
  pdfLocked: {
    code: 'E411',
    cause: 'A PDF chosen as the resume asks for a password.',
    words: 'That PDF is locked with a password. Save a copy without one, then try again.',
  },
  pdfNoText: {
    code: 'E404',
    cause: 'A PDF chosen as the resume had no text in it to read, as a scan has none.',
    words:
      'That PDF has no text fillfree can read. It may be a scan; one saved from a document works.',
  },
  wordUnopened: {
    code: 'E405',
    cause: 'A Word file chosen as the resume had no document in it that would open.',
    words: 'fillfree couldn’t open that Word file.',
  },
  wordDamaged: {
    code: 'E406',
    cause: 'A Word file chosen as the resume opened, but its document couldn’t be read.',
    words: 'fillfree couldn’t read that Word file. It may be damaged.',
  },
  resumeMadeNoSense: {
    code: 'E407',
    cause:
      'A resume was read, but nothing was found in it, or what was couldn’t be made into a profile.',
    words: 'fillfree couldn’t make sense of that resume. Try another file, or type the basics.',
  },
  resumeUnread: {
    code: 'E408',
    saves: true,
    cause:
      'Reading a resume failed in a way the other resume codes don’t name: the browser couldn’t hand over the file, or what was read couldn’t be saved.',
    words: 'fillfree couldn’t read that file. Try another, or type the basics.',
  },
  backupMade: {
    code: 'E402',
    cause: 'A backup couldn’t be made, or handed to the browser to download.',
    words: 'fillfree couldn’t make the backup. Try again.',
  },
  csvMade: {
    code: 'E409',
    cause: 'The CSV of applications couldn’t be made, or handed to the browser to download.',
    words: 'fillfree couldn’t make the CSV. Try again.',
  },
  csvRead: {
    code: 'E410',
    cause: 'The browser didn’t give fillfree the CSV chosen to import.',
    words: 'fillfree couldn’t read that file. Try again.',
  },
  sitesRead: {
    code: 'E504',
    cause: 'Which sites fillfree may use couldn’t be read from the browser.',
    words: 'fillfree couldn’t read which sites it may use. Reload the page to try again.',
  },
  speechRefused: {
    code: 'E505',
    cause: 'The browser’s speech service refused to listen, though the microphone was allowed.',
    words: 'Your browser won’t let fillfree use its speech service here. Type it instead.',
  },
  speechUnreached: {
    code: 'E506',
    cause: 'The browser’s speech service, on its maker’s servers, couldn’t be reached.',
    words: 'Couldn’t reach the speech service. Try again, or type it.',
  },
  speechFailed: {
    code: 'E507',
    cause:
      'Listening failed with an error from the browser that the other speech codes don’t name.',
    words: 'That didn’t work. Type it instead.',
  },
  speechPackMissing: {
    code: 'E508',
    cause: 'Chrome couldn’t download the speech pack that hears on this device.',
    words: 'Chrome couldn’t get its speech pack. Type it instead.',
  },
  settingNotCopied: {
    code: 'E511',
    cause:
      '“Copy” was pressed beside a setting to give another app, such as the one Ollama needs before it answers fillfree, and the browser wouldn’t put it on the clipboard.',
    words: 'fillfree couldn’t copy it. Select it and copy it yourself.',
  },
  boardsUnreached: {
    code: 'E602',
    saves: true,
    cause:
      'Looking for a job’s own page on the employers’ boards failed: a board couldn’t be reached, or what was found couldn’t be kept.',
    words: 'Couldn’t reach the boards. Try again.',
  },
  calendarNotCalendar: {
    code: 'E605',
    cause:
      'An address pasted in Settings’ Calendars gave a page that isn’t an iCal calendar, as a sign-in page is.',
    words: 'That address isn’t a calendar. Paste the one that ends in .ics.',
  },
  calendarBusyOnly: {
    code: 'E606',
    cause:
      'A calendar pasted in Settings’ Calendars shares only when its owner is busy, so no event has a title to find an interview by.',
    words:
      'That calendar shares only when you’re busy. Publish it with titles and locations, then paste its address.',
  },
  calendarUnreachedLater: {
    code: 'E607',
    cause:
      'A calendar read every hour couldn’t be fetched: its site couldn’t be reached, took over 30 seconds, or answered with an error.',
    words: 'fillfree couldn’t reach it, and tries again every hour.',
  },
  calendarNoLonger: {
    code: 'E608',
    cause:
      'A calendar read every hour gave a page that isn’t an iCal calendar, as when its private address is reset.',
    words: 'Its address no longer opens a calendar. Remove it, then add the new one.',
  },
  calendarBusyNow: {
    code: 'E609',
    cause:
      'A calendar read every hour now shares only when its owner is busy, so no event has a title to find an interview by.',
    words: 'It now shares only when you’re busy. Publish it with titles and locations.',
  },
  postingUnreached: {
    code: 'E610',
    cause:
      'A job on the job board was opened, and the site it was found on didn’t give its posting: it couldn’t be reached or read, or the job has just closed there.',
    words: 'fillfree couldn’t get this job’s posting.',
  },
  boardUnreached: {
    code: 'E611',
    cause:
      'The job board’s files couldn’t be downloaded: its index, or a country’s jobs. There’s no connection, or its host is down.',
    words: 'The job board couldn’t be reached. Check your connection, then try again.',
  },
  startupJobsUnreached: {
    code: 'E612',
    cause:
      'A Startup Jobs key was pasted in Settings, and Startup Jobs didn’t say whether it takes it: it couldn’t be reached, took too long, or answered with something else. The key wasn’t kept.',
    words: 'Startup Jobs didn’t answer, so the key isn’t saved. Try again in a minute.',
  },
} as const satisfies Readonly<Record<string, ErrorEntry>>;

/** The title and the line before the list, in the dialog `ERRORS.dataLeft` ends. */
export const DATA_LEFT = {
  title: 'Some of it couldn’t be deleted',
  lead: 'The rest is gone. fillfree couldn’t delete:',
} as const;

/** An error whose words name what it was about: a site, a question, or how many fields. */
export interface NamedErrorEntry extends Pick<ErrorEntry, 'code' | 'saves' | 'cause'> {
  readonly words: (name: string) => string;
}

export const NAMED_ERRORS = {
  choicesUnread: {
    code: 'E303',
    cause: 'A list on the page, opened for its card, gave no choices fillfree could read.',
    words: (asked) =>
      `fillfree couldn’t read the choices for “${asked}”. Answer it on the page itself.`,
  },
  notTakenOut: {
    code: 'E307',
    cause:
      'Undoing a run, fields fillfree had filled couldn’t be emptied, though the person hadn’t changed them.',
    words: (count) =>
      count === '1'
        ? 'fillfree couldn’t empty this field. Change it on the page.'
        : `fillfree couldn’t empty these ${count} fields. Change them on the page.`,
  },
  siteRemoved: {
    code: 'E502',
    cause:
      'A site the person allowed wasn’t taken off the browser’s list of sites fillfree may use.',
    words: (site) =>
      `fillfree couldn’t remove ${site}. Try again, or remove it in your browser’s settings.`,
  },
  siteAsked: {
    code: 'E503',
    cause:
      'The browser couldn’t be asked to allow a site: one fillfree came with, or every one, to show a job’s posting.',
    words: (site) =>
      `fillfree couldn’t ask your browser for ${site}. Try again, or allow it in your browser’s settings.`,
  },
  typedUnkept: {
    code: 'E187',
    saves: true,
    cause:
      'Answers typed on a form’s own page, offered in the side panel once the person sent it themselves, weren’t kept for the next form.',
    words: (them) => `fillfree couldn’t keep ${them}. Try again.`,
  },
  calendarRefused: {
    code: 'E509',
    cause:
      'Adding a calendar in Settings’ Calendars, the browser’s prompt for the calendar’s site was answered no.',
    words: (site) =>
      `fillfree can’t read it without your OK for ${site}. Add it again and allow it.`,
  },
  calendarStillRefused: {
    code: 'E510',
    cause:
      'A calendar’s site had its OK taken back in the browser’s settings, and the prompt to allow it again, at its row’s “Allow” in Settings’ Calendars, was answered no.',
    words: (site) => `fillfree can’t read it without your OK for ${site}.`,
  },
  siteUnread: {
    code: 'E601',
    cause:
      'Reading the company’s own site for hooks gave nothing: no page on it could be fetched, or their AI’s request for the hooks failed.',
    words: (domain) => `${domain} couldn’t be read.`,
  },
  sitePeopleUnread: {
    code: 'E603',
    cause:
      'Looking for people on a company’s own site gave nothing: the browser couldn’t ask for the site, or its home page couldn’t be fetched or wasn’t a web page on the site.',
    words: (domain) => `fillfree couldn’t read ${domain}. Try again.`,
  },
  calendarUnreached: {
    code: 'E604',
    cause:
      'A calendar’s address couldn’t be fetched: its site couldn’t be reached, took over 30 seconds, or answered with an error.',
    words: (site) => `fillfree couldn’t reach ${site}. Check the address and try again.`,
  },
} as const satisfies Readonly<Record<string, NamedErrorEntry>>;

/** The codes of what wasn’t written to this device. */
export const UNSAVED: ReadonlySet<string> = new Set(
  [...Object.values<ErrorEntry>(ERRORS), ...Object.values<NamedErrorEntry>(NAMED_ERRORS)]
    .filter(({ saves }) => saves === true)
    .map(({ code }) => code),
);

/** A named error's code, and its words with the name in them. */
export const named = ({ code, words }: NamedErrorEntry, name: string) => ({
  code,
  words: words(name),
});

export type ErrorName = keyof typeof ERRORS;

/** A failure's words with its code, for where no line can sit under them, as in a toast. */
export const withCode = ({ words, code }: Pick<ErrorEntry, 'words' | 'code'>) =>
  `${words} Code ${code}.`;

/** The code a toast's words end with, as `withCode` writes it: none for one that says no error. */
export const codeIn = (text: string): string | undefined => /Code (E\d{3})\.$/u.exec(text)?.[1];
