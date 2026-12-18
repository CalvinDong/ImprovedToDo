"""Draws sequence diagrams as plain inline SVG. Styling comes from the page's CSS classes."""
import textwrap
from html import escape

CHAR = 6.7   # px per character at 12px, generous so fallback fonts still fit
LINE = 15

def wrap(text, px):
    width = max(8, int(px / CHAR))
    out = []
    for part in text.split("\n"):
        out += textwrap.wrap(part, width, break_on_hyphens=False) or [""]
    return out

def sequence(fig_id, parts, steps, col=200, aria=""):
    """parts: [(id, title, subtitle)]. steps: ('msg', a, b, text, kind) | ('note', [ids], text, tone) | ('phase', text)"""
    left = 16
    n = len(parts)
    W = left * 2 + col * n
    xs = {p[0]: left + col * (i + 0.5) for i, p in enumerate(parts)}
    top = 14
    head_h = 46
    life_top = top + head_h
    y = life_top + 18
    body = []

    for step in steps:
        kind = step[0]
        if kind == "phase":
            h = 24
            body.append(f'<rect class="phase" x="0" y="{y}" width="{W}" height="{h}"/>')
            body.append(f'<text class="phase-t" x="{left}" y="{y + 16}">{escape(step[1])}</text>')
            y += h + 14
        elif kind == "msg":
            _, a, b, text, style = step
            x1, x2 = xs[a], xs[b]
            span = abs(x2 - x1)
            lines = wrap(text, span - 24)
            ly = y + 12
            for i, line in enumerate(lines):
                body.append(f'<text class="lab" x="{(x1 + x2) / 2:.1f}" y="{ly + i * LINE}" text-anchor="middle">{escape(line)}</text>')
            ay = y + len(lines) * LINE + 6
            cls = "arrow dash" if style == "dash" else "arrow"
            body.append(f'<line class="{cls}" x1="{x1:.1f}" y1="{ay}" x2="{x2 + (-6 if x2 > x1 else 6):.1f}" y2="{ay}" marker-end="url(#head-{fig_id})"/>')
            y = ay + 16
        elif kind == "note":
            _, ids, text, tone = step
            x_a = min(xs[i] for i in ids) - col / 2 + 10
            x_b = max(xs[i] for i in ids) + col / 2 - 10
            lines = wrap(text, (x_b - x_a) - 22)
            h = len(lines) * LINE + 14
            cls = "note guard" if tone == "guard" else "note"
            body.append(f'<rect class="{cls}" x="{x_a:.1f}" y="{y}" width="{x_b - x_a:.1f}" height="{h}" rx="4"/>')
            for i, line in enumerate(lines):
                body.append(f'<text class="note-t" x="{x_a + 11:.1f}" y="{y + 19 + i * LINE}">{escape(line)}</text>')
            y += h + 14

    end = y + 4
    out = [f'<svg viewBox="0 0 {W} {end + 8}" role="img" aria-label="{escape(aria)}" xmlns="http://www.w3.org/2000/svg">']
    out.append(f'<defs><marker id="head-{fig_id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="currentColor"/></marker></defs>')
    for pid, title, sub in parts:
        x = xs[pid]
        out.append(f'<line class="life" x1="{x:.1f}" y1="{life_top}" x2="{x:.1f}" y2="{end}"/>')
    out += body
    for pid, title, sub in parts:
        x = xs[pid]
        out.append(f'<rect class="actor" x="{x - col / 2 + 14:.1f}" y="{top}" width="{col - 28}" height="{head_h}" rx="5"/>')
        out.append(f'<text class="actor-t" x="{x:.1f}" y="{top + 20}" text-anchor="middle">{escape(title)}</text>')
        out.append(f'<text class="actor-s" x="{x:.1f}" y="{top + 36}" text-anchor="middle">{escape(sub)}</text>')
    out.append("</svg>")
    return "\n".join(out)
