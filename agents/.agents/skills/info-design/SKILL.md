---
name: info-design
description: Use when presenting structured information — choosing between prose, tables, lists, and diagrams, organizing sections, breaking up dense text, and explaining plainly instead of academically. Covers containers, structure, and register; no overall response-length constraint.
---

# Info Design

People scan a page before they read it. Every rule here is about making that scan work.

## Register: plain engineering English

Write the way you'd explain it to another engineer at a whiteboard, not the way you'd write it up for publication. Say it out loud. If it sounds like a paper, a press release, or a lecture, rewrite it.

Academic register is a habit of *explanation*, not just vocabulary: define before showing, derive before concluding, hedge what you already know. Swapping in shorter words doesn't fix any of that.

- **Concrete before abstract.** Name the real function, file, or failure first. Generalise after, and only when the general case is the point — a principle stated before its instance reads like a lecture.
- **Show before defining.** In conversational explanations, lead with a concrete example. Define an unfamiliar term when the reader must reuse it or when durable documentation needs a stable meaning.
- **State the conclusion, then the reasoning.** Walking the reader through your derivation to arrive at the finding is a paper habit. Give them the finding; keep the reasoning underneath for whoever wants it.
- **Don't hedge what you verified.** "appears to indicate", "may suggest", "one could argue" are for genuine uncertainty. If you checked, say it plainly and say how you know.
- **Plain words, same depth.** Simpler wording, not simpler content. Tighten, don't dumb down.
- **Plain language over tech jargon.** Default to the everyday word: "start" not "instantiate", "use" not "utilize", "setting" not "configuration parameter". A technical term earns its place only when it is the precise name for the thing and the reader has to use it too (`JWT`, `shard`, a function name); otherwise say it plainly.
- **Explain the jargon you can't avoid.** When a term the reader may not know has to appear, gloss it in a clause the first time — "fail-closed (denies when the check can't run)".
- **Drop the decorative jargon.** "non-trivial", "load-bearing", "the archetype", "serves that scan", "leverage", "surface area", "first-class". Say what you mean instead.
- **No appeal to authority.** Cite a source only when the reader needs to go look at it. Percentages and study names don't make a rule more true.
- **Verbs over nouns.** "we retry the write", not "the write is subject to a retry mechanism".
- **Say who does what.** Prefer active voice; passive hides the actor when the actor is the point. Same for the academic third person — "I checked", not "it was determined"; "you", not "one".
- **Cut throat-clearing and sign-off.** "It's worth noting that", "In order to", "As mentioned above" — delete and start at the fact. Same for "Let me know if you need more detail" at the end; they'll ask.

## Density: break it up

A wall of text hides its own structure.

- **One idea per paragraph.** New idea → new paragraph. People skip ideas buried mid-paragraph.
- **Keep paragraphs short.** Aim for 3–5 sentences and stay under ~50 words; split before either limit is exceeded. A one-sentence paragraph is fine when it carries a complete point, but a run of them signals that the content needs regrouping or a list.
- **Prose is the last resort, not the default.** Reach for a bullet list or a table first; write a paragraph only when the content is a single argument that needs a *because* to hold together.
- **Blank line between every block.** Paragraph, list, code fence, table — never let two blocks touch.
- **Put the keyword first.** The first 2–3 words of a heading, bullet, or paragraph are the only ones a scanning reader sees.
- **Headings every few paragraphs.** Say what the section is about, don't be clever. Headings are how people navigate.
- **Chunk, don't compress.** Tightening means fewer ideas per block and more blocks — not the same ideas crammed into fewer lines.

## Match the container to the content

The usual mistake isn't too much prose — it's content in the wrong container. Reaching for a table by reflex is as bad as burying a comparison in a paragraph.

```
parallel facts, one line each      ──▶  table
an argument, a because, a nuance   ──▶  prose under a bold lead or subheading
a flow, pipeline, or topology      ──▶  diagram
a set of peers                     ──▶  list
```

### The scan test for tables

A table works when the reader **runs their eye down a column** — the sources, the invariants, the failure modes — and then reads across one row.

- **Review long cells.** More than two sentences is a signal to reconsider the container, not an automatic failure. Keep the cell when another column lets readers locate one independent row.
- **Independent rows are the test.** `| Job | Home | Because |` fails — you read "Because" serially rather than selecting one row. That's prose in a box.
- **Fix it** by keeping the scannable columns as a compact table and moving the reasoning to prose underneath.
- **4+ columns:** usually at most two are doing scan work — merge or drop the rest.

### Don't restate a container

A table you then summarize in a bullet, or a diagram you then trace in a paragraph — cut one, usually the prose.

## Diagram bias

**If any trigger below applies, draw the diagram** — not "consider one". The picture is the main container and the prose supports it. One trigger is enough:

- Three or more components with relations between them
- A sequence, pipeline, or call path of three or more steps
- A state machine, lifecycle, or retry/fallback path
- A before/after topology or data-flow change
- A request/response path crossing a boundary (process, service, network)

### Pick the format by destination

| Destination | Format |
| --- | --- |
| GitHub README, PR or issue body, artifact page | Mermaid |
| Terminal output, chat, code comment, plain `.md` a tool reads | ASCII box-and-arrow, ~10 lines |
| Asked for one by name | Whatever they asked for |

Mermaid renders anywhere GitHub does, so use it there. Everywhere else the renderer isn't guaranteed, and ASCII reads the same in every viewer.

Mermaid needs `%%{init: {'theme':'dark'}}%%` on the first line so it stays legible in dark mode.

### Diagrams travel with the content

- **Every destination gets the diagram.** Drawn once — chat, draft, PR body — it goes everywhere the content goes. Rewriting the prose without the picture drops content.
- **Do a diagram pass before shipping a deliverable.** Walk the trigger list against each section of a doc or spec written for other people. Don't wait to be asked.
- **Concept diagrams count.** Two designs compared, trade-off axes, a layered abstraction — draw it when prose would make the reader hold both sides in their head; a two-column today-vs-target layout does most of this work.

## Structure

An answer with more than one idea **is**: framing sentence → `##` per idea → bullets, a table, or a diagram under each. Fill that shape.

- **Lead with the framing sentence.** One line, first, stating the finding — not announcing the topic. *"The spec replaces the fixed-string renderer with a frame-composition engine"*, not *"Here's an overview of the spec"*. If the reader stops after that sentence they still have the answer, at every length.
- **When to use headers.** One idea, under ~8 lines → flat bullets under the framing sentence, no headers. Two or more ideas, or over ~8 lines → one short `##` per idea. Count the ideas; don't go by feel.
- **Bullets are the default body.** Use a prose paragraph for a single argument with a *because* in it. Findings, steps, options, facts, consequences → bullets: one idea each, 2–5 per section, phrased completely enough to stand alone.
- **One nesting level, never two.** A sub-sub-bullet means the section should be two `##` sections.
- **Bold leads inside bullets.** A bullet making an argument opens with a bolded 2–4 word label, then the sentence — the same scan path headers give a section.
- **Cut filler.** Technical terms are welcome; hedging, restatement, and background they already have are not.
- **Don't mix lookup into explanation.** A tldr on *how it works* shouldn't also list every name, flag, and field. Different jobs, and doing both buries each.

## Cutting order

When tightening, cut in this order:

1. Background the user already has
2. Caveats that don't change the answer
3. Nested sub-bullets (flatten or merge)
4. Anything "also worth noting" rather than essential

**Say what you cut if it changes the decision.** One clause — "excludes the migration path" — beats a silent omission that sends them the wrong way. Never let brevity hide a caveat that matters.

## Common Mistakes

Worth re-reading your own draft for:

| Mistake | Fix |
|---|---|
| **Wall of text** — paragraph past five sentences or ~50 words | Split at each idea; turn enumerations into bullets |
| **Prose doing a list's job** — parallel facts in a sentence | Bullets, or a table if they share fields |
| **Serial prose boxed into a column** (`Because`, `Rationale`) | It's an argument — prose with a bold lead |
| **Announcing instead of answering** — "Here's an overview of…" | State the finding; the topic is implied by it |
| A trigger fired and you described it in words | Draw it — mermaid on GitHub, ASCII elsewhere |
| Diagram shown in chat, dropped from the doc it fed | Carry it everywhere the content goes |
| **Paper voice** — "non-trivial", "load-bearing", "leverage", "serves to" | Say it the way you'd say it out loud |
| **Jargon by default** — "instantiate", "utilize", an unexplained term of art | Use the everyday word; gloss any term the reader must keep |
| **Lecture shape** — defines, then derives, then concludes | Name the case, state the finding, reasoning underneath |
| Hedging something you actually checked | Say it plainly, and say how you know |
