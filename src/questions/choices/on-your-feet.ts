import type { StoryKind } from '../themes';
import type { Four } from './by-theme';

/**
 * What a story was about, for work done on your feet, with people or things, and for studying. As
 * `FOR_ANYONE`'s, each says how it started and no more, and goes with any of its kind's next steps.
 */
export const ON_YOUR_FEET = {
  care: {
    disagreement: [
      'A colleague and I had different ideas about who to see first',
      'Somebody wanted to change the rota in a way that left one shift short',
      'A relative wanted something that I didn’t think the patient wanted',
      'I thought somebody wasn’t ready to go home and a colleague thought they were',
    ],
    mistake: [
      'I wrote something in the wrong place in somebody’s notes',
      'I forgot to pass something on when I handed over',
      'I told a relative the wrong time to come in',
      'I left a job for the next shift and didn’t tell them',
    ],
    lead: [
      'Handovers kept running over and people were leaving late',
      'Nobody could ever find the equipment we needed',
      'New starters were being shown things differently by everybody',
      'The stock cupboard was always a mess and nobody had time for it',
    ],
    learning: [
      'We got a new machine and I was the first on shift to use it',
      'I was moved to a ward I’d never worked on',
      'The notes moved onto a computer and I was used to paper',
      'I had to look after somebody with something I’d only read about',
    ],
    deadline: [
      'We were short of staff and it all still had to be done by handover',
      'Somebody new was brought in when we were already full',
      'Two people needed me at once near the end of a shift',
      'Somebody was going home that day and none of the paperwork was done',
    ],
    proud: [
      'I made a sheet that told new people where everything was kept',
      'I changed how we set up a room so nobody had to go looking for things',
      'I made picture cards for somebody who couldn’t tell us what they needed',
      'I wrote out the steps for something people were always asking me about',
    ],
    helping: [
      'A student was nervous about doing something for the first time',
      'A patient was learning to do something for themselves again',
      'A colleague wasn’t sure how to use something new on the ward',
      'Somebody new kept being asked things they didn’t know yet',
    ],
    any: [
      'A relative was upset and wanted answers I didn’t have',
      'A patient didn’t want the help they’d been told they needed',
      'The shift got busy all at once and people were waiting',
      'A patient had asked for something and it had been forgotten',
    ],
  },
  teaching: {
    disagreement: [
      'A parent wanted more homework for their child and I didn’t think it’d help',
      'Another teacher and I wanted to deal with the same pupil differently',
      'We couldn’t agree how to teach something we all taught',
      'Somebody wanted to move a pupil to another group and I didn’t',
    ],
    mistake: [
      'I planned a lesson that was far too hard for them',
      'I marked some work with the wrong answers',
      'I sent a message home with the wrong date in it',
      'I forgot to tell people about a change to the day',
    ],
    lead: [
      'Everybody was making their own worksheets for the same lesson',
      'Nobody was keeping the reading books in any order',
      'Parents kept asking the same questions at the gate',
      'The end of the day was chaos and nobody had sorted it out',
    ],
    learning: [
      'I had to teach something I hadn’t looked at since school',
      'I had to cover a class of an age I’d never taught',
      'We started using new software for marks and homework',
      'A pupil joined who needed a kind of help I’d never given',
    ],
    deadline: [
      'Reports were due and I still had lessons to plan',
      'A trip was coming up and half the forms weren’t back',
      'The school show was close and half of it wasn’t ready',
      'Somebody was off sick and their marking still had to be done',
    ],
    proud: [
      'I made a set of cards for pupils who found reading hard',
      'I made a quiz to get a quiet class talking',
      'I made a plan of the day for a pupil who got worried by changes',
      'I rewrote a lesson that never used to work',
    ],
    helping: [
      'A pupil had fallen behind and stopped trying',
      'A pupil was trying hard and still couldn’t get it',
      'A new teaching assistant wasn’t sure what they were meant to do',
      'Another teacher was having a hard time with a class I knew',
    ],
    any: [
      'A class wouldn’t settle and the lesson was getting away from me',
      'A parent was upset about something that had happened that day',
      'The thing I’d planned to use for a lesson wasn’t working',
      'Two pupils fell out and it was getting in the way of the lesson',
    ],
  },
  service: {
    disagreement: [
      'A customer wanted a refund we weren’t supposed to give',
      'My manager did the rota in a way I didn’t think was fair',
      'A colleague thought some jobs could wait for the next shift and I didn’t',
      'My manager wanted to move things round and I thought it’d slow us down',
    ],
    mistake: [
      'I gave somebody the wrong order',
      'I put the wrong price on something',
      'I forgot to order something and we ran out',
      'I told a customer we had something and we didn’t',
    ],
    lead: [
      'The stockroom was a mess and everybody lost time in it',
      'The queue built up at the same time every day',
      'New people were being left to work it out for themselves',
      'Nobody was checking the dates on things at the back',
    ],
    learning: [
      'We got new tills and I was on the first shift with them',
      'I was put on a section I’d never worked before',
      'The person who usually closed was off and it was left to me',
      'I had to learn the whole menu before the weekend',
    ],
    deadline: [
      'A big delivery came and we were about to open',
      'Somebody didn’t turn up and it was our busiest day',
      'A big group came in with no booking close to the end of the night',
      'We had to change the whole display before the morning',
    ],
    proud: [
      'I made a list for closing up that anybody could follow',
      'I changed how the stockroom was laid out so you could find things',
      'I made a sheet of the questions customers always asked',
      'I worked out a quicker way to set up in the morning',
    ],
    helping: [
      'Somebody new was on the till with a queue and was panicking',
      'A colleague had been put on a section they didn’t know',
      'A colleague was dreading dealing with complaints',
      'Somebody was on their first weekend and looked ready to walk out',
    ],
    any: [
      'A customer was angry about something that wasn’t my fault',
      'Something a customer had ordered hadn’t turned up',
      'It got busy all at once and there were only a few of us',
      'A customer wanted something we don’t normally do',
    ],
  },
  hands: {
    disagreement: [
      'Somebody wanted to skip a check to save time and I didn’t',
      'A colleague and I wanted to do the same job in a different order',
      'The office had planned a job in a way that couldn’t be done',
      'Somebody thought I was being too slow and I thought I was being careful',
    ],
    mistake: [
      'I loaded something in the wrong place and it had to come back out',
      'I measured something wrong',
      'I picked the wrong item and it nearly went out',
      'I left something behind at the last job',
    ],
    lead: [
      'Things kept getting put back in the wrong place',
      'The same machine kept stopping and people just restarted it',
      'New starters were learning from whoever was nearest',
      'Nobody was writing down what had been used',
    ],
    learning: [
      'I had to use a machine I’d never used before',
      'We went from paper to scanners',
      'I was sent on a job that was different from anything I’d done',
      'I had to take over from somebody who’d been doing it for years',
    ],
    deadline: [
      'A delivery came in late and it still had to go out that day',
      'A machine broke down in the middle of a big order',
      'A couple of the team were off and there was as much to do as ever',
      'The customer needed it finished before the weekend',
    ],
    proud: [
      'I changed how things were laid out so there was less walking',
      'I got something going that had been out of use for months',
      'I made something to hold a part that usually took two people',
      'I put the steps for a job up where everybody could see them',
    ],
    helping: [
      'Somebody new was struggling to keep up',
      'A colleague was doing a job in a way that was hurting their back',
      'Somebody was scared of using a machine',
      'Somebody kept getting the same job wrong and getting told off for it',
    ],
    any: [
      'We turned up and the job wasn’t what we’d been told',
      'Something was damaged and nobody knew when it had happened',
      'A customer came out to complain while we were working',
      'The weather changed and the plan for the day was no good',
    ],
  },
  student: {
    disagreement: [
      'We were doing a group project and wanted to take it different ways',
      'Somebody in my group wanted to split the work in a way I thought was unfair',
      'I thought we’d picked a topic that was too big and the others didn’t',
      'Somebody in my group wanted to start again near the end',
    ],
    mistake: [
      'I misread what an assignment was asking for',
      'I left something to the last night and it went wrong',
      'I lost some work because I hadn’t saved it anywhere else',
      'I said I’d do a part of a group project and forgot about it',
    ],
    lead: [
      'Nobody in our group was getting it started',
      'Everybody in our group was waiting for somebody else to decide',
      'People on my course kept missing the same announcements',
      'Our group kept meeting and not getting anywhere',
    ],
    learning: [
      'I had to use something for a project that we hadn’t been taught',
      'I missed a few weeks and had to catch up',
      'I picked a subject I had no background in',
      'I had to present something I’d only just read about',
    ],
    deadline: [
      'I had two things due on the same day',
      'Somebody left our group and their part still had to be done',
      'Something broke the night before we had to hand it in',
      'I had a shift at work and an essay due the next morning',
    ],
    proud: [
      'I built something for a project and kept going after it was marked',
      'I made notes that other people on my course asked for',
      'I made something small for a problem I had every day',
      'I made something for a society I was in',
    ],
    helping: [
      'Somebody on my course was about to give up on a subject',
      'Somebody in my group didn’t understand their part and hadn’t said',
      'A friend was stuck on something I’d only just worked out',
      'Somebody new had joined late and was behind',
    ],
    any: [
      'Something I’d planned for a project turned out not to work',
      'Somebody in my group stopped answering messages',
      'I had to ask for more time and I didn’t like asking',
      'I had work and study on the same day and couldn’t do both properly',
    ],
  },
} satisfies Record<string, Record<StoryKind, Four>>;
