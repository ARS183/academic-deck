# Process: outline, comment rounds, speaker script

Three files next to the deck carry the work between sessions: `outline.md` (approved plan and
record), `author_comments.md` (the author's comments), and `speech_script.md` (what to say).

## 1. Outline first (Step 1)

Write `outline.md` before any slide and ask the author to approve it:

```markdown
# <venue>: presentation outline (v1, for the author's approval)

Written <date>. Talk of <n> minutes for <audience>. Sources: <files>.

## Versions
| Version | Date | Change |

## Slides (<n> main, about <m> min)
| # | Title | Exhibit | Numbers on the slide (source) | Time |

## Sources of every number
## Not on the slides (speaker notes only)
```

- Every number on a slide has its source in the table: the file and the table, figure, or line.
- The times add up to the talk length.
- The author's approval is a version row, with the author's words quoted. Build slides only
  after it.

## 2. Comment rounds (Step 8)

The author comments in `author_comments.md`, in general and per-slide sections, possibly over
several rounds ("Second-round comments"). For each round:

1. Restate each comment as one change, in the author's terms. A question gets an answer, not
   only a change.
2. Apply the changes; general comments apply to every slide, including figures and captions.
   A preference that will hold for later talks goes into the profile or `glossary.json` too, with
   the author's agreement.
3. Rebuild, and check lint, the layout check, and the PDF page count.
4. Append a dated section to `outline.md`:

```markdown
## 9. Second-round comments (v4, 2026-11-19)

Comments: "Second-round comments" in author_comments.md. 13 slides, layout check clean, PDF 13 pages.

- **Title:** "Progress of T5.1: RA-HPO Performance, Thin Fractures and Borehole Effects".
- **Author's question, "... am I right?":** yes. <the answer, with its source>.
- **Removed:** <what, and the author's reason>.
```

Slide numbers in comments are the footer numbers. In a theme that does not count the title slide
(GeoHEAT), slide 1 is the first content slide.

## 3. Speaker script (after the slides are final)

Offer `speech_script.md` for the final deck:

- Plain English in short sentences, for a speaker whose first language is not English.
- One section per slide, headed with the slide number and its time; the times add up to the talk
  length at about 125 words per minute.
- A table of how to say each symbol and acronym ("χ: kai", "FDTD: F-D-T-D") and each large number.
- Actions in brackets, not spoken: "[point to panel (b)]".
- Say which slides to shorten first if the talk runs long.
