import type { StoryKind } from '../themes';
import type { Four } from './by-theme';

/**
 * What a story was about, for work done mostly at a desk. As `FOR_ANYONE`'s, each says how it
 * started and no more, and goes with any of its kind's next steps.
 */
export const AT_A_DESK = {
  software: {
    disagreement: [
      'A teammate wanted to rewrite something right before a release and I didn’t',
      'I didn’t agree with what somebody asked me to change in a code review',
      'The designer wanted something that would’ve taken longer than they thought',
      'Two of us had different ideas about how something should be built',
    ],
    mistake: [
      'Something I shipped broke a page that people were using',
      'I fixed one bug and caused another one',
      'I said a piece of work was small and it really wasn’t',
      'Something worked on my machine and didn’t work on anybody else’s',
    ],
    lead: [
      'Everybody set the project up differently and it kept causing problems',
      'Our tests kept failing for no reason and people just ran them again',
      'We only heard about problems from the people using it',
      'Nobody was keeping track of the small bugs people told us about',
    ],
    learning: [
      'I had to work in a language I’d never used before',
      'I was given a bug in a part of the code I’d never opened',
      'We moved to a new framework and I’d only used the old one',
      'The person who’d built something had left and I had to change it',
    ],
    deadline: [
      'A release was close and something big still didn’t work',
      'Somebody needed a demo sooner than we’d planned',
      'A bug turned up on the day we were meant to release',
      'The plan changed halfway through and the date didn’t',
    ],
    proud: [
      'I built a small tool that did something we’d been doing by hand',
      'I rebuilt a page that had been slow for as long as anybody could remember',
      'I wrote a guide to the part of the code everybody was scared of',
      'I made something in my own time because I wanted it to exist',
    ],
    helping: [
      'Somebody new was stuck getting the project to run',
      'A teammate had been on the same bug all day',
      'Somebody didn’t understand the comments on their code review',
      'Somebody who doesn’t code had to change something on our site',
    ],
    any: [
      'Something broke late in the day and people were waiting on it',
      'Somebody asked for something that couldn’t be built the way they wanted',
      'A customer had a problem that none of us could make happen',
      'Two people wanted different things built first',
    ],
  },
  design: {
    disagreement: [
      'A developer said something I’d designed couldn’t be built in time',
      'Somebody senior wanted a change that I thought would confuse people',
      'A teammate and I wanted to lay the same page out differently',
      'People wanted to skip testing it with anybody and I didn’t',
    ],
    mistake: [
      'I designed something that looked fine until real content went into it',
      'I handed something over with a part missing and it got built like that',
      'I forgot to check how a page would look on a small phone',
      'I worked from an old version of the brief',
    ],
    lead: [
      'Everybody was using slightly different buttons and it looked a mess',
      'Nobody was asking the people who used it what they thought',
      'We kept having the same conversation as nobody wrote down what we’d decided',
      'Nobody checked how things looked once they were built',
    ],
    learning: [
      'I had to design for a kind of work I knew nothing about',
      'We switched to a new design tool and I had work due in it',
      'I had to run a session with users and I’d never done one',
      'I had to read a lot of numbers to decide what to do next',
    ],
    deadline: [
      'The brief changed after I’d nearly finished',
      'The developers were ready to start and the designs weren’t done',
      'Somebody asked for one more version the day before it was due',
      'Two teams needed designs from me in the same week',
    ],
    proud: [
      'I redesigned a form that people kept giving up on',
      'I made a set of parts so we could stop drawing the same thing again',
      'I drew a simpler version of a page everybody complained about',
      'I made a short guide to how we write things on the screen',
    ],
    helping: [
      'Somebody new didn’t know where any of our files were',
      'A developer was working from a design that didn’t tell them enough',
      'Somebody had to present their work and was dreading it',
      'A teammate had redone the same screen so often they’d lost track',
    ],
    any: [
      'People trying out something I’d made got stuck in the same place',
      'Somebody wanted it to look just like another company’s page',
      'Two people gave me opposite feedback on the same thing',
      'Something had been built and it wasn’t what I’d drawn',
    ],
  },
  data: {
    disagreement: [
      'Somebody wanted to use a number I didn’t trust',
      'Two of us read the same results in different ways',
      'I thought we needed more data and somebody else wanted to go ahead',
      'Somebody wanted a chart that made it look better than it was',
    ],
    mistake: [
      'I found a mistake in my numbers after I’d shared them',
      'I’d left something out of the data and didn’t notice for days',
      'I used an old version of a file',
      'I got two columns the wrong way round',
    ],
    lead: [
      'Everybody worked the same figure out in a different way',
      'Nobody could tell where a number in the report came from',
      'The same report was being made by hand every week',
      'Nobody kept track of who had asked us for what',
    ],
    learning: [
      'I had to use a method I’d only read about',
      'I was given data from a part of the business I didn’t know',
      'I had to write something in a language I’d never used',
      'The person who’d built a report had left and it stopped working',
    ],
    deadline: [
      'The data came in late and the report was still due',
      'The numbers stopped matching the day before a presentation',
      'Somebody senior wanted an answer by that afternoon',
      'Something had to be run again and the date didn’t move',
    ],
    proud: [
      'I built a report people could read without me there to explain it',
      'I wrote something that cleaned up data we’d been fixing by hand',
      'I made one chart that did the job of a page of tables',
      'I wrote down what every column in our data meant',
    ],
    helping: [
      'Somebody had been given a spreadsheet and didn’t know where to start',
      'Somebody new couldn’t work out how to get at the data',
      'A colleague had to explain results to people who don’t like numbers',
      'Somebody had been stuck on the same error all morning',
    ],
    any: [
      'The results weren’t what anybody had hoped for',
      'Two numbers that should’ve matched didn’t',
      'Somebody asked a question the data couldn’t answer',
      'Something I relied on for my work stopped being sent',
    ],
  },
  selling: {
    disagreement: [
      'Somebody wanted to promise a customer something I knew we couldn’t do',
      'We couldn’t agree what an advert should say',
      'A customer wanted money off and I didn’t think we should give it',
      'A colleague wanted to send one more email and I thought it was too many',
    ],
    mistake: [
      'I sent an email to a lot of people with a mistake in it',
      'I told a customer something would be ready and it wasn’t',
      'I posted something with the wrong date on it',
      'I didn’t call somebody back when I’d said I would',
    ],
    lead: [
      'Nobody was writing down why customers said no',
      'We were sending the same message to everybody',
      'Customers kept asking the same thing and we wrote the answer out each time',
      'Nobody looked at how a campaign had done once it was over',
    ],
    learning: [
      'I had to sell something I didn’t really understand yet',
      'I was given the company’s accounts and I’d only ever posted on my own',
      'I had to run an event and I’d never done one',
      'I had to use a tool that everybody else already knew',
    ],
    deadline: [
      'A campaign was about to go out and the main picture wasn’t ready',
      'A customer wanted a quote by the end of the day',
      'Things for an event turned up with half of it missing',
      'It was nearly the end of the month and we were behind',
    ],
    proud: [
      'I made a page of answers to the things customers always asked',
      'I rewrote the first email new customers get from us',
      'I made a simple list of who to call and when',
      'I put together a leaflet that explained it in plain words',
    ],
    helping: [
      'Somebody new was scared of picking up the phone',
      'A colleague was stuck on a customer’s problem and getting fed up',
      'A colleague kept losing the same kind of sale',
      'A colleague had to give a talk and had never done one',
    ],
    any: [
      'A customer was angry about something from before my time',
      'A customer said they were thinking of leaving',
      'Something went out that we hadn’t all agreed on',
      'A customer had been passed around and nobody had given them an answer',
    ],
  },
  office: {
    disagreement: [
      'Somebody wanted to change a spreadsheet that everybody relied on',
      'Somebody in another department thought something was our job and I didn’t',
      'My manager wanted to send something I didn’t think was ready',
      'A supplier and I had different ideas about what we’d agreed',
    ],
    mistake: [
      'I sent something to the wrong person',
      'I put a wrong figure in a report',
      'I booked two things for the same time',
      'I missed an email that somebody was waiting for me to answer',
    ],
    lead: [
      'Everybody kept their own version of the same spreadsheet',
      'The same thing was late every month and nobody asked why',
      'People kept emailing round for the same information',
      'Meetings kept ending with nobody sure who was doing what',
    ],
    learning: [
      'We changed systems and I had to use the new one straight away',
      'The person who did the month end was away and it came to me',
      'I was asked to take notes on something I knew nothing about',
      'I had to learn the rules for something we’d never done before',
    ],
    deadline: [
      'Something had to be sent that day and a piece of it was still missing',
      'The figures didn’t match and they were due that afternoon',
      'A few people needed something from me on the same morning',
      'A meeting was brought forward and nothing was ready for it',
    ],
    proud: [
      'I made a spreadsheet to add up things we’d been adding up by hand',
      'I wrote a guide to a job only one person knew how to do',
      'I sorted out a shared folder that nobody could find anything in',
      'I made a form to save people emailing back and forth',
    ],
    helping: [
      'Somebody new had been left with a job nobody had explained',
      'A colleague was behind and the end of the month was coming',
      'Somebody was nervous about using the new system',
      'Somebody had to speak in a meeting and was dreading it',
    ],
    any: [
      'Something had gone missing and everybody thought somebody else had it',
      'Somebody was chasing me for something I was still waiting for',
      'Somebody outside the company was unhappy with how long we were taking',
      'A plan changed after everybody had been told about it',
    ],
  },
} satisfies Record<string, Record<StoryKind, Four>>;
