"""deckfig.py: slide-scale matplotlib figures for academic-deck decks (reference/figures.md).

    import sys; sys.path.insert(0, "<skill>/scripts")
    import deckfig as df
    import matplotlib.pyplot as plt

    df.setup()                                     # CMU Sans, slide-pixel sizes, SVG text as paths
    fig, ax = plt.subplots(figsize=df.px(690, 400))          # 690 x 400 px on the slide
    df.check("peak ratio, case A", value, printed=1.01, decimals=2)   # stop if data != printed
    df.save(fig, "assets/fig/perf.svg")            # stop on text overlaps, then write the SVG
    df.write_log("figure_numbers.txt")             # every checked value, for the outline record

Sizes are in slide pixels: with figsize = px(w, h) and 72 dpi, 1 pt of the figure is 1 px on the
1280x720 slide, so a 20 pt label is a 20 px label in the deck. Keep text at 15 to 20 px.

Needs matplotlib (and numpy, which it brings). Nothing here changes data: check() only compares.
"""
from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib import font_manager  # noqa: E402
from matplotlib.patches import FancyArrowPatch  # noqa: E402
from matplotlib.text import Text  # noqa: E402

SKILL = Path(__file__).resolve().parents[1]
FONTS = SKILL / "themes" / "shared" / "cmu-sans"
PX = 1 / 72  # one slide pixel in inches at 72 dpi

# Beamer theme colours (themes/tudelft, themes/geoheat): blue accent, black ink, grey, block fills.
BLUE, BLACK, GREY, ALERT = "#0180C7", "#000000", "#808080", "#FF0000"
BLOCK_HEAD, BLOCK_BODY, LIGHT = "#CCE5F4", "#E6F2F9", "#D9D9D9"

LOG: list[str] = []


def px(width: float, height: float) -> tuple[float, float]:
    """figsize for a figure that is width x height pixels on the slide."""
    return width * PX, height * PX


def setup(font_size: float = 20, tick_size: float = 18, legend_size: float = 18) -> None:
    """Register CMU Sans and set slide-scale defaults. Text sizes are slide pixels (15 to 20)."""
    for size in (font_size, tick_size, legend_size):
        if not 15 <= size <= 20:
            raise SystemExit(f"deckfig.setup: {size} px is outside 15-20 px, the legible range on a slide")
    for f in ("cmunss.otf", "cmunsx.otf", "cmunsi.otf"):
        font_manager.fontManager.addfont(str(FONTS / f))
    plt.rcParams.update({
        "figure.dpi": 72, "savefig.dpi": 72,
        "svg.fonttype": "path", "font.family": "CMU Sans Serif", "font.size": font_size,
        "mathtext.fontset": "custom", "mathtext.rm": "CMU Sans Serif",
        "mathtext.it": "CMU Sans Serif:italic", "mathtext.bf": "CMU Sans Serif:bold",
        "axes.edgecolor": BLACK, "axes.labelcolor": BLACK, "xtick.color": BLACK, "ytick.color": BLACK,
        "axes.spines.top": False, "axes.spines.right": False, "axes.linewidth": 1.0,
        "axes.labelsize": font_size, "xtick.labelsize": tick_size, "ytick.labelsize": tick_size,
        "legend.frameon": False, "legend.fontsize": legend_size, "lines.linewidth": 2.2,
    })


def check(name: str, value: float, printed: float, decimals: int) -> None:
    """Stop unless value rounds to the number printed in the source (paper, supplement, record)."""
    if round(value, decimals) != printed:
        raise SystemExit(f"{name}: data {value} does not round to the printed {printed}")
    LOG.append(f"{name}: {value:.6g} (printed {printed})")


def check_text(path: str | Path, snippet: str) -> None:
    """Stop unless the source file contains the snippet (a quoted number, a table row)."""
    path = Path(path)
    if snippet not in path.read_text():
        raise SystemExit(f"{path.name}: '{snippet}' not found")
    LOG.append(f"{path.name} contains: {snippet}")


def write_log(path: str | Path = "figure_numbers.txt") -> None:
    Path(path).write_text("\n".join(LOG) + "\n")


# ---------------------------------------------------------------- overlap check
def _drawn_ticks(axis):
    try:
        return axis._update_ticks()  # the ticks matplotlib actually draws (inside the view)
    except Exception:  # noqa: BLE001 - private API; fall back to every major tick
        return axis.get_major_ticks()


def _segments_hit(points, box) -> bool:
    """True if the polyline through points (display coords) enters the box."""
    x0, y0, x1, y1 = box

    def inside(p):
        return x0 <= p[0] <= x1 and y0 <= p[1] <= y1

    def cross(p, q):
        # Liang-Barsky clip of segment pq against the box.
        dx, dy = q[0] - p[0], q[1] - p[1]
        t0, t1 = 0.0, 1.0
        for pk, qk in ((-dx, p[0] - x0), (dx, x1 - p[0]), (-dy, p[1] - y0), (dy, y1 - p[1])):
            if pk == 0:
                if qk < 0:
                    return False
            else:
                t = qk / pk
                if pk < 0:
                    t0 = max(t0, t)
                else:
                    t1 = min(t1, t)
                if t0 > t1:
                    return False
        return True

    pts = [tuple(p) for p in points]
    return any(inside(p) for p in pts) or any(cross(pts[i], pts[i + 1]) for i in range(len(pts) - 1))


def overlaps(fig, lines: bool = True, shrink: float = 0.5) -> list[str]:
    """Text that touches other text, an axis spine, a tick mark, or (lines=True) a plotted line or
    arrow. Boxes come from matplotlib's renderer, so the check sees the figure as it will be saved."""
    fig.canvas.draw()
    r = fig.canvas.get_renderer()

    def box(artist):
        b = artist.get_window_extent(r)
        return (b.x0 + shrink, b.y0 + shrink, b.x1 - shrink, b.y1 - shrink)

    def meets(a, b):
        return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]

    texts, tick_labels = [], set()
    for ax in fig.axes:
        for axis in (ax.xaxis, ax.yaxis):
            for t in _drawn_ticks(axis):
                for lab in (t.label1, t.label2):
                    if lab.get_visible() and lab.get_text().strip():
                        texts.append(lab)
                        tick_labels.add(id(lab))
    seen = {id(t) for t in texts}
    for t in fig.findobj(Text):
        if id(t) in seen or not t.get_visible() or not t.get_text().strip():
            continue
        if t.axes is not None and t in [*t.axes.get_xticklabels(), *t.axes.get_yticklabels()]:
            continue  # tick label outside the view: not drawn
        texts.append(t)

    def label(t):
        return f'"{t.get_text().strip()[:30]}"'

    found = []
    boxes = [(t, box(t)) for t in texts]
    for i, (a, ba) in enumerate(boxes):
        for b, bb in boxes[i + 1:]:
            if meets(ba, bb):
                found.append(f"text {label(a)} overlaps text {label(b)}")

    for ax in fig.axes:
        obstacles = [(f"the {k} spine", box(s)) for k, s in ax.spines.items() if s.get_visible()]
        for axis, name in ((ax.xaxis, "x"), (ax.yaxis, "y")):
            for t in _drawn_ticks(axis):
                for tl in (t.tick1line, t.tick2line):
                    if tl.get_visible():
                        obstacles.append((f"a {name} tick mark", box(tl)))
        for t, bt in boxes:
            if id(t) in tick_labels and t.axes is ax:
                continue  # a tick label sits on its own axis by design; text-text covers crowding
            for what, bo in obstacles:
                if meets(bt, bo):
                    found.append(f"text {label(t)} touches {what}")
        if not lines:
            continue
        paths = [("a plotted line", ln, ln.get_transform().transform(ln.get_xydata()))
                 for ln in ax.lines if ln.get_visible() and len(ln.get_xydata()) > 1]
        # Arrows: patches on the axes, and the arrow of every annotation (it belongs to the text).
        arrows = [c for c in [*ax.patches, *ax.get_children()] if isinstance(c, FancyArrowPatch)]
        arrows += [t.arrow_patch for t in ax.texts if getattr(t, "arrow_patch", None) is not None]
        for p in dict.fromkeys(arrows):
            if p.get_visible():
                verts = p.get_transform().transform(p.get_path().vertices)
                paths.append(("an arrow", p, verts))
        for t, bt in boxes:
            if id(t) in tick_labels or t.get_bbox_patch() is not None:
                continue  # a text with its own background masks what is under it
            own = getattr(t, "arrow_patch", None)
            for what, art, pts in paths:
                if art is own:
                    continue
                if _segments_hit(pts, bt):
                    found.append(f"text {label(t)} crosses {what}")
    return sorted(set(found))


def save(fig, path: str | Path, allow: tuple[str, ...] = (), lines: bool = True) -> Path:
    """Stop on text overlaps (unless a message contains one of the allow substrings), then write
    the SVG at slide scale with a reproducible file (no date, fixed hash salt)."""
    problems = [p for p in overlaps(fig, lines=lines) if not any(a in p for a in allow)]
    path = Path(path)
    if problems:
        raise SystemExit(f"{path.name}: " + "; ".join(problems))
    path.parent.mkdir(parents=True, exist_ok=True)
    plt.rcParams["svg.hashsalt"] = path.stem
    fig.savefig(path, format=path.suffix.lstrip(".") or "svg", bbox_inches="tight", pad_inches=0.04,
                transparent=True, metadata={"Date": None} if path.suffix == ".svg" else None)
    plt.close(fig)
    return path
