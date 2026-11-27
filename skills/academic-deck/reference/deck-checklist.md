# Deck Checklist

Every item is binary. Do not deliver until all pass.

## Content

- [ ] **A1 Ghost deck.** Extract the content-slide titles in order (the Take-away bullets with `titleStyle: "topic"`). They read as one coherent paragraph; with claim titles, every title is a claim, not a label.
- [ ] **A2 Density.** `node scripts/lint-text.js index.html` reports zero `BODY_WORDS`, or each one is an accepted override.
- [ ] **A3 Exhibits.** Every results slide has `exhibitsPerResult` exhibits (one by default; with two, the model and its result), the key finding annotated on the figure, and every new model shown as a figure.
- [ ] **A4 Attribution.** Every borrowed figure has an on-slide source line; every citation resolves to a References entry, or to a full entry in a caption with `references: "inline"`.
- [ ] **A8 Ending.** The last content slide is Conclusions; no blank slide; a Thank You slide only with `ending: "thankyou"`, directly after Conclusions.
- [ ] **A16 Panels.** Every panel letter in a figure, (a), (b), (c), is explained in its caption (lint `PANEL_REF`).
- [ ] **A17 Symbols.** Every symbol on a slide or in a figure is defined on that slide, in words, at first use (η₀, χ, εr).
- [ ] **A18 Numbers answer the Aim.** Every number on a slide answers that slide's Aim. A number that needs a second slide to explain is said in the talk or dropped.
- [ ] **A19 Grammar.** With `slideGrammar` set, every result slide runs Aim, Setup, Result, Take-away; the Take-away gives one physical reading of the exhibit before any comparison (lint `GRAMMAR`).
- [ ] **A20 Glossary.** Zero `GLOSSARY` errors; every `GLOSSARY` warning read and either fixed or kept on purpose.
- [ ] **A14 Budget.** Content-slide count is inside the band for the declared `talkMinutes`.

## Language

- [ ] **A5 Style.** Zero em dashes; en dashes only in ranges; one spelling variant; zero banned words; `et al` with a period.
- [ ] **A11 Citation purity.** One mode only. Author-year resolves to References; numeric is ascending and complete.
- [ ] **A13 Config fidelity.** `deck.config.json` (with its profile) matches the intake answers, and lint passes against it. Every override has the author's reason and is in the delivery note.
- [ ] **A15 Density legality.** `dense` only with `handout` or `defense`; body ceiling matches the mode.

## Theorems

- [ ] **A12 Theorem integrity.** Numbers consecutive; every `thm-ref` resolves; no empty labels; `∎` right-aligned and above the footer; no block crosses a slide boundary; no overflow.

## Visual

- [ ] **A6 Visual QA.** All N slides screenshotted and inspected (`qa/contact.png` first, then each `qa/sNN.png`): no overflow, clipping, contrast failure, footer collision, or orphaned heading. `scripts/layout-check.js` is clean.
- [ ] **A21 Figures.** Deck figures are at slide scale (`scripts/deckfig.py`), saved without text overlaps, and every number in them is checked against its source in `figure_numbers.txt`.
- [ ] **A7 PDF.** Page count equals slide count (`scripts/build.js` checks it); 16:9; fonts embedded.
- [ ] **A9 Equations.** Every equation renders; no missing glyphs; SVG inherits colour; baseline aligns with body text; no equation number from the paper, only the deck's own `(n)`.
- [ ] **A10 Portability.** `index.html` opens offline from a clean directory, no network, fonts inlined (lint reports `OFFLINE`).

## Commands

```bash
node scripts/build.js .
```

It assembles `index.html` from `slides.src.html`, then runs fonts, equations, theme CSS, asset
injection, footers, numbering, lint, visual QA with the contact sheet, the layout check, and PDF
in order;
the individual commands are in `SKILL.md` Step 6.

## Manual pass

- [ ] Read the deck aloud once; fix any sentence you cannot say in one breath.
- [ ] Every bullet earns its line; delete the ones that only restate the title.
- [ ] Every number on a slide traces to the paper or the data.
- [ ] No `[TODO: source]` remains.
- [ ] Projector test: stand 1.5 m from the screen; every label is legible.
