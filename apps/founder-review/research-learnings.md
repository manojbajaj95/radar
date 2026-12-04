# Research system learnings

Notes from the December 2026 profile reruns. The prompt is `founder-research.md`. Public web search uses Exa. These runs used `thinkingmachines/inkling-2-mini` through OpenRouter.

Meet means the person is worth a partner meeting because the record shows exceptional capability or trajectory. It does not require startup traction. Watch means the record is strong and still short of that bar.

## Agreed calls

| Person | System | Agreed call | What the brief got wrong |
| --- | --- | --- | --- |
| Progyan Das | Watch | Meet | Withheld Meet because Backpropaganda has thin revenue. Read overlapping 2024 dates at Microsoft, MIT SGI, and Caltech as stacked senior posts. |
| Adithya S K | Meet | Meet | Called an 8-month Microsoft Research fellowship and a 6-month Apple internship senior pedigree. Listed workshop papers as ICCV, NAACL, AAAI, NeurIPS, and CHI. Used self-reported grant size and “only Indian team.” |
| Aakanksha Naik | Watch | Meet | Withheld Meet because she has not founded a company. Called a named Dolma data contribution and a large ACL co-authorship “co-developed OLMo.” |
| Deepanshu Pal | Watch | Watch | Tied him to Meta’s July 2025 acquisition of PlayAI. His Head of Growth role ended in July 2024. Traffic figures are his own. |
| Manoj Bajaj | Watch | Watch | Called five months at FalconX a zero-to-one role and Minttr a verified exit. Said there was no public funding. He describes a venture round at Ruzo before the company shut. |

## What worked

- The briefs found real public evidence: the Emergent Ventures note, the MIT SGI fellows list, OmniParse’s star count, the Meta Llama Impact Grant post, the PlayAI acquisition reports, and the ACL pages for OLMo and Dolma.
- Progyan’s brief correctly called the papers NeurIPS workshops rather than main-track papers.
- The concern section caught self-reported performance claims when it treated them as claims rather than proof.
- A saved brief keeps the sources, so a wrong sentence can be checked.

## What failed

The prompt says to judge capability and trajectory, and to leave early startup traction out of the verdict. The runs did not follow that.

- “No startup experience” in the concern examples became the verdict for Progyan and Aakanksha. Adithya passed that test because he already had a founder title.
- “Lead with what the person is doing now,” and “say what would change Watch to Meet,” pushed the decision onto the current company. Missing customers became the revisit trigger.
- The strength examples name NeurIPS, Google, OpenAI, and SpaceX. The model then treated a workshop as the main conference and an internship as a senior role at a named company.
- “Take the public profile at face value” accepted self-reported traffic, grant size, job level, and exit claims. It also missed overlapping dates.
- “Top 1%” and “top 10%” were labels. The briefs did not name the comparison group, so Adithya could be called top 1% and Aakanksha top 10% in the same system.
- A long author list was summarized as if the person had built the system.

## Prompt changes to make

- One exceptional, sourced signal in a domain is enough for Meet. Missing customers, revenue, headcount, or a founder title cannot be the reason for Watch or Pass.
- Lead with the strongest verified achievement. Use the current company as context.
- Label every paper as main track, workshop, or poster before using the conference name.
- Match job level and dates to the profile. A fellowship or internship is not a senior research seat. Overlapping full-time roles are a concern.
- A number the person wrote about themselves can appear in the record. It cannot be the main reason for Meet unless a second source states it.
- Name the person only when an acquisition, round, or award page names them, or their dates cover that event.
- On a paper with many authors, state the named contribution. Do not write that they built the project unless a source says they led it.
- The percentile sentence must name the group, such as people at this stage in that domain.
