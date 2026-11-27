# Figures

How deck figures are made, so their labels are legible on the slide and every number in them is
the number in the source. The helpers are in `scripts/deckfig.py` (needs matplotlib).

## 1. Draw at slide scale

A paper figure shrunk into a slide has unreadable labels. Draw the deck's own figure at the size
it occupies on the 1280×720 slide:

```python
import sys; sys.path.insert(0, "<skill>/scripts")
import deckfig as df
import matplotlib.pyplot as plt

df.setup()                                         # CMU Sans, 20 px labels, 18 px ticks
fig, ax = plt.subplots(figsize=df.px(690, 400))    # 690 × 400 px on the slide
```

- `figsize = (px/72, px/72)` at 72 dpi, so 1 pt in the figure is 1 px on the slide.
- Text at 15 to 20 px; `setup()` refuses other sizes.
- CMU Sans for the beamer themes, the deck's own typeface; `svg.fonttype = "path"`, so the SVG
  needs no font.
- Colours from the theme: `df.BLUE`, `df.BLACK`, `df.GREY`, `df.ALERT`, `df.BLOCK_HEAD`,
  `df.BLOCK_BODY`. One highlighted series, the rest neutral (`THEME.md`, Charts).
- Size the `<img>` on the slide to the figure's pixel size; do not scale it up or down by more than
  a few percent.

## 2. Check every number while the figure is made

Every plotted or quoted number is compared with the manuscript, the supplement, or the record as
the script runs. The script stops on a mismatch:

```python
df.check("thin brine 1 mm, chi (%)", chi, printed=6.0, decimals=1)
df.check_text(MANUSCRIPT, "53--133")            # a number quoted on the slide
df.write_log("figure_numbers.txt")               # next to the deck; cite it in outline.md
```

This is the default for any deck built from a paper. It catches a stale figure (a value recomputed
after the paper changed) and a rounding slip (data 1.57 where the paper prints 1.56).

## 3. Re-rendering a paper figure

When a paper figure is reused, call the paper's own figure function at slide scale. Change only the
presentation: label positions, a duplicated axis label, font sizes. Never change data, ranges, or
texts that carry meaning. Record each change in the script's docstring:

```python
"""profile.svg: manuscript Figure 9 at 860 × 405 px.
Changes: labels at 103 ns moved to 110 ns (the minus of "-22.0 dB" touched the ticks);
the duplicate "Source height (m)" label of panel (b) left out."""
```

## 4. No text overlaps

`scripts/layout-check.js` sees HTML boxes, not the inside of a figure. `df.save()` measures the
figure with matplotlib's renderer before it writes the file, and stops when a text touches another
text, an axis spine, a tick mark, a plotted line, or an arrow:

```python
df.save(fig, "assets/fig/profile.svg")
# profile.svg: text "−22.0 dB" touches a y tick mark
```

A text with its own background box may sit on a line. For an overlap that is intended, pass a
substring of the message: `df.save(fig, path, allow=("crosses a plotted line",))`, and say why in
the docstring.

## 5. Panels and symbols

- Label panels (a), (b), (c) in the figure and explain each one in the caption.
- Give the `<img>` an `alt` text that names the panels, or `data-panels="a,b,c"`, so lint can
  check the caption (`PANEL_REF`).
- A symbol that appears only in the figure is defined in the caption.
