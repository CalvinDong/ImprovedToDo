# Auth flow diagrams

Diagrams of how sign-up, sign-in, token renewal, logout and password reset work,
with the explanation around them. `auth-flows.png` is the whole page as an image.

These are written by hand from the code, not generated from it. When a flow
changes (the session checks, the throttles, the emails, the logout steps), update
`build.py` or `template.html` and rebuild, or the picture will be wrong.

| File | What it is |
| --- | --- |
| `template.html` | The page: the text, the styles and the placeholders for the figures |
| `build.py` | The seven figures, as data. Fills the placeholders and writes `index.html` |
| `seq.py` | Draws a sequence diagram as plain SVG from a list of steps |
| `auth-flows.png` | A full-page screenshot, in the dark theme |

## Rebuild

Python 3 only, no packages:

```bash
cd docs/auth-flows
python3 build.py        # writes index.html, which is not committed
open index.html
```

## Re-take the screenshot

With Chrome. Set the window height a little above the page's, which is about
8,500 pixels, and trim the empty space from the bottom afterwards:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
  --hide-scrollbars --window-size=1200,9400 --virtual-time-budget=6000 \
  --screenshot="$PWD/shot.png" "file://$PWD/index.html"
```

The page follows the viewer's light or dark theme, and headless Chrome renders
dark. The fonts come from Google Fonts, so it needs a network connection.

## Editing a diagram

A sequence diagram is a list of steps in `build.py`:

- `("msg", from, to, "label", "")` is a request. Use `"dash"` as the last item
  for a response or an email.
- `("note", [who, ...], "text", "guard")` is a box across those columns. Use
  `"guard"` for a check that protects something, and `""` for a plain note.
- `("phase", "title")` is a band that separates stages.

The parts diagram and the session diagram are laid out by hand in `build.py`, as
coordinates. Move a box and its arrows together.
