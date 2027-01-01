# Privacy

fillfree keeps your job search in your browser. It has no account, and the one thing it sends me is
anonymous daily totals: counts of what it did, with nothing that says who you are or where you're
applying, which you can turn off. This page says what stays on your device, what goes where and
why, and what you can do about it. It describes fillfree as it's built now, and changes with it.

## What stays on your device

Everything fillfree keeps is in your browser, in storage only fillfree can read: your profile and
resume, the answers and stories you give it, the jobs it finds, your applications and what each
one sent, and your settings. The keys and sign-ins for your AI, and your key for Startup Jobs, are
kept in a database of their own, which a backup never includes.

## What goes where

**Your AI.** What a task needs goes to the AI you connected, and only there: for example, a form's
questions with the parts of your profile and your saved answers that answer them, one of its
questions with the job's posting and your resume (without your name or contact details) to suggest
what you could answer, the questions you answered on earlier forms (not your answers) to find one a
form asks in other words, a job posting's text, or your resume's text where fillfree can't read part
of it by itself. To write an answer from one of your stories, it gets the story, two more of them at
most, the job's posting, your resume (without your name or contact details), the answers already
drafted on that form, as you left them, notes on how you write, and drafts you changed for questions
like it on other forms, so the answer fits the job, sounds like you and says nothing twice. Before
one of your stories goes, the people in it are named by who they are to you ("my manager"), not by
name, and sums of money by how big they are, unless you choose to send them exactly. A story you
keep private is never sent. Settings, "Usage", lists what fillfree has asked your AI to do. With
Chrome's built-in AI, or a model server on your own computer, what your AI is sent never leaves your
device.

**Signing in to your AI.** "Continue with ChatGPT" signs in on OpenAI's own site, and "Connect with
OpenRouter" on OpenRouter's. What they give back is kept with your other keys.

**The job sites you apply on.** fillfree fills in the application form on the page you have open,
in your browser, as you would type it. An application is sent only when you send it, or when
you've turned on auto-submit, which works only on applicant-tracking sites, with a daily limit. On
LinkedIn, fillfree fills Easy Apply only when you ask it to.

**Job boards.** To find jobs, fillfree reads public job listings from the boards listed in
Settings, "Sites fillfree may use". Those requests ask only for listings. To find a job's own
page, fillfree asks a board for the company by name. Where a search may name a company fillfree
doesn't know, it asks seven boards for one by that name, but only when you press "Look for them".

**The job board.** As you set up, once you go on from the step for your resume, or once you press
"restore a backup", or else the first time you open the Jobs page, fillfree downloads every
country's open jobs from jobs.fillfree.app, and works out which fit you in your browser. They're
files, the same for everyone. It lists all of them until you choose countries, there or in Settings,
"Job board". Choosing no country turns it off: nothing more is downloaded, and what's here is
deleted, but for jobs you've opened.

To score them, it also downloads which jobs ask for the words in your profile. Neither your profile
nor any word in it is sent. The words of all the jobs are split into numbered packs, dozens of words
or more in each, and fillfree asks for the packs yours are in. A request says which file it wants
and nothing else about you, so it doesn't say which word it's for. All of them together do say which
packs your words are in, which could tell your profile from someone else's.

Where the words you search for find few jobs or none, it also downloads the list of companies whose
job boards are empty, to see if you named one. It's one list of them all, the same for everyone, and
what you typed isn't sent. The request does say that a search found little.

No code of mine runs there, and I keep no log of who asks for a file. Cloudflare, which hosts them,
sees your address and the files you ask for, to deliver them. The jobs in the countries you've chosen
are asked for first. Where that's everywhere, as it is until you choose, those where you said you can
work come first, or else where your profile says you live. So the order can suggest which those are.
If you open that part of Settings before any of that, fillfree downloads only the list of countries.

**A job you open.** As you open a job on the Jobs page, fillfree asks the site it was found on for its
posting, straight from your browser and without your cookies. That's a job board, or the system an
employer's careers site is on: those in Settings, "Sites fillfree may use", and Gem and Zoho
Recruit, which let any page read their postings. The site can tell that someone at your address
opened that job, as it can when you go to its page yourself, and is told nothing else about you.

A job on an employer's site that's on none of these is a link there, and nothing is asked for, until
you press "Show it here" on one. Your browser then asks you about all websites, as each employer has
its own. With your yes, the page of a job you open is asked for in the same way as above, and
fillfree reads nothing else with it. It still asks before it reads or fills in a form on a site you
haven't allowed, and before it reads a company's website for an answer. While its side panel is
open, it can see the address of the page beside it, and does nothing on that page until you press
fillfree's icon there. Take your yes back in Settings, "Sites fillfree may use".

**Companies' logos.** Beside each job in the list, and on each of your applications' cards, fillfree
shows the company's logo, from logos.fillfree.app. They're hosted as the job board's files are: the
same for everyone, with no code of mine and no log. The logos are split by the companies' names into
4,096 numbered packs, most with several companies in them, and fillfree asks for the packs that the
companies on your screen are in. A request says which pack it wants, not which company it's for. All
of them together do say which packs you've needed, which could suggest the companies whose jobs you
look at or apply for. Your browser keeps a pack for a week before it asks for it again.

**Startup Jobs.** For the countries you see jobs in, fillfree also reads jobs from startup.jobs, straight
from your browser. Without a key it reads the site's public feed, which is the same for everyone. In
Settings, "Job board", you can add a key of your own, from an account there, and fillfree tries
it with one request before saving it. From then on its requests carry your key, so Startup Jobs can
tell they're yours: they say which countries those are, and which job a posting is asked for. They
say nothing of your profile, and your key goes to Startup Jobs alone.

**A company's own website.** For a "why us" answer, fillfree reads a company's website only after
you've allowed it on that site. The same goes for a website you give it on the Jobs page to find a
company's jobs: once you allow it, fillfree reads ten of its pages at most, without your cookies,
and then asks the job board they lead to.

**Web search.** When you ask fillfree to look a company up, the search runs through your AI's own
web search, on providers that have one. It's part of your request to your AI, under your
provider's policy.

**Your voice.** When you talk on a card, your browser turns your speech into words. Firefox does it
on your device, and so does Chrome where it can, after a one-time download it asks you about.
Where it can't, Google's servers do it, or Microsoft's in Edge, and fillfree says so before it
listens.

**Anonymous daily totals.** Once a day, fillfree sends counts of what it did to its one server, at
totals.fillfree.app: how far setup got, the forms it filled and the fields it filled and left on
each kind of application site, the errors you saw by their code, how many applications, interviews
and offers you marked, and fillfree's version, your browser and your computer's system. Never your
name or email, anything you typed, a job title, a company, a page's address, or an ID. Every
install's counts are added up there, where anyone can see them. The server keeps only those totals,
no report and no IP address, and its logs are off. Cloudflare, which runs it, sees your address to
deliver the request, as it does for any site it serves. In Chrome and Edge they're on from install;
in Firefox they're sent only while Firefox's permission for "technical and interaction data"
allows them. [TELEMETRY.md](TELEMETRY.md) lists every field.

## Your AI provider's policy

What you send your AI is handled under its provider's policy:

- A ChatGPT plan, or an OpenAI key:
  [OpenAI's privacy policy](https://openai.com/policies/privacy-policy/).
- A Gemini key: [Google's terms for the Gemini API](https://ai.google.dev/gemini-api/terms) and
  [Google's privacy policy](https://policies.google.com/privacy).
- OpenRouter: [OpenRouter's privacy policy](https://openrouter.ai/privacy), and that of the
  provider whose model answers.
- An Anthropic key: [Anthropic's privacy policy](https://www.anthropic.com/legal/privacy).
- Any other server you connect: the policy of whoever runs it.

### Google's free tier

On a free Gemini key, Google may use what you send to improve its products, and human reviewers may
read it. fillfree says so where you add the key. Google asks people not to send personal
information that way, and a resume is personal information, so if it matters to you, use a paid key
or another kind of AI.

## What you can do

- **Settings, "Your AI"**: remove a connection, and its key or sign-in goes with it.
- **Settings, "Anonymous totals"**: turn them off, which deletes what's counted and not sent yet,
  and see each report this browser sent in the last 30 days. In Firefox, its add-ons manager turns
  them off too.
- **Settings, "Job board"**: "Remove key" deletes your key for Startup Jobs, and "Change
  countries" changes what's read, or stops it.
- **Settings, "Your data"**: download a backup (without your keys), restore one, or "Delete all my
  data", which deletes everything fillfree keeps, keys and sign-ins included.
- **Settings, "Sites fillfree may use"**: take back a site you allowed.
- **Settings, "How fillfree writes as you"**: "Forget them" clears the changes it learns your
  writing from.
- **Your stories**: "Keep private" keeps one out of every answer and every request; "Send exact
  sums" sends a story's sums as you told them.
- Removing fillfree from your browser deletes everything it kept there.

Questions about any of this are welcome as an issue on fillfree's GitHub.
