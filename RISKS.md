# Founders Circle: the four risks (version 1)

11 December 2026. Main points only. The level beside each risk is our own view.

**Where things stand.** The feature is built and runs on a stand-in Founder OS with made-up
data. Laura approved the direction on 20 November. It has not yet been connected to the real
Founder OS or used by real founders.

## 1. Value: medium

Will founders want it and use it?

| Main risk | What we know | How it is reduced |
| --- | --- | --- |
| It is built on a small base of founder input | 2 of about 80 founders gave input. Both want peer help, on their own terms and with little effort. Laura's calls shaped the rest | Start with a pilot list of founders Laura picks, and measure before opening to everyone |
| Founders do not know it exists, or skip it because it is new | There is no place today where founders learn what changed in the Founder OS | **Partly reduced.** Laura agreed to hold a session on the Founder OS upgrades that walks through every Founders Circle feature. It also starts inside the monthly update founders already fill in, so nobody has to find it |
| A slow start: few helpers, few answers | In online groups most people read and few write (the common "90-9-1" pattern) | Asks go by name to a founder who has been through the same thing, one founder per blocker per week. Anyone can also help from the board. Volta staff can name whom to ask |

## 2. Usability: medium

Can founders use it in their normal month without extra effort?

| Main risk | What we know | How it is reduced |
| --- | --- | --- |
| Sharing adds a step to the monthly update | Not yet timed with real founders | Two presses: Next, then Submit, on the same page with no pop-up (Laura's own request). "Only Volta" is one tap |
| The AI's card does not match what the founder meant | On 57 made-up blockers, Claude Sonnet 5.5 met 19 of 24 pass marks; typical card in about 2 seconds, slowest 3.6 | The founder sees the card and can change the topic before anything is saved. If the AI is slow or down (5-second limit), the card shows the founder's own words. No card failed in the test's 114 calls |
| Too many emails, or emails that need a login | Founders ignore non-urgent email, and logging in from an email puts them off | One email a week. At most 2 asks per founder a month. Three answers work from the email without signing in |

## 3. Feasibility: medium

Can it be built and made to work on the real Founder OS?

| Main risk | What we know | How it is reduced |
| --- | --- | --- |
| It has not run on the real Founder OS | Built on the same stack (Next.js, React, TypeScript, Supabase Postgres). 4,243 automated tests pass and the production build is clean. A code review on 12 December found no critical fault; 8 of its 10 major findings are fixed and 2 are open (`CODE-REVIEW.md`) | It meets the OS in 9 named places only, each with a written swap step (`HANDOFF.md`). An off switch and the pilot list stay on until the maintainer is satisfied |
| The ten launch companies are known by name only | We hold no description, logo or CEO for them, and have not checked that each is in the Founder OS under that spelling | Nothing about them is made up: screens show what the OS holds, or the name alone. One command switches their founders on and reports any name it cannot find (`HANDOFF.md`, section 6) |
| Slack, email and calendar access | We do not know what the OS may connect to | Version 1 uses links only, which need no permissions |

## 4. Viability: low to medium

Can Volta keep it running, afford it, and is it allowed?

| Main risk | What we know | How it is reduced |
| --- | --- | --- |
| The maintainer has to take it on | One person looks after the Founder OS | Same stack, every file documented, the tests go with the code, and stand-ins are marked for removal |
| Privacy and data rules | Blocker text goes to Claude's API, processed in the United States or worldwide and kept up to 30 days. Volta prefers Canada | Known names and contact details are taken out first. The founder chooses who sees each blocker. Every privacy rule is enforced in the database and has a test. **Open:** a zero-retention agreement, or a Canada-hosted route |
| Running cost | About US$0.013 per blocker in the test | Roughly US$1 a month if 80 founders each share one blocker. No other paid service |

## Still open

- Laura: the pilot founders, the consent list and what the directory card may show, a read of the on-screen wording, the date of the session.
- Maintainer: answers on sign-in, the monthly form's save, the scheduler and the AI data rule.
- Us: a timed run of the sharing step with real founders once the pilot starts.
