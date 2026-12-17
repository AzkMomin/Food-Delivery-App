"""Draws the pictures used in meal-time notifications, and the small status-bar badge.

    public/notify/<kind>.jpg   one wide food drawing per kind of dish (720 x 360)
    public/badge-96.png        the bowl mark in white, for Android's status bar

Run from the main folder after changing scripts/food_art.py or the logo:
    python3 scripts/make-notify-images.py
Needs: pip install cairosvg pillow
"""
import io
import os
import sys

import cairosvg
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import food_art  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'notify')


def wide_svg(kind):
    """The 160 x 120 drawing in the middle of a 2:1 picture, the table colour carried to the edges."""
    inner, outer = food_art.BACK[kind]
    uid = 'n'
    body = food_art.D[kind].replace('__ID__', uid)
    common = food_art.COMMON.replace('__ID__', uid)
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="360" viewBox="-40 0 240 120"><defs>'
        f'{common}<radialGradient id="{uid}bg" cx="0.5" cy="0.45" r="0.62">'
        f'<stop offset="0" stop-color="{inner}"/><stop offset="1" stop-color="{outer}"/></radialGradient></defs>'
        f'<rect x="-40" width="240" height="120" fill="url(#{uid}bg)"/>{body}</svg>'
    )


def badge_svg():
    """The bowl and its steam as one white shape. Android uses only the shape, not the colours."""
    return '''<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 64 64">
  <path d="M22 9c-5 5 5 7 0 13M32 6c-5 5 5 8 0 15M42 9c-5 5 5 7 0 13" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
  <path d="M8 29h48c0 14-10.7 25-24 25S8 43 8 29z" fill="#fff"/>
  <rect x="5" y="25" width="54" height="7" rx="3.5" fill="#fff"/>
</svg>'''


def main():
    os.makedirs(OUT, exist_ok=True)
    for kind in food_art.KINDS:
        png = cairosvg.svg2png(bytestring=wide_svg(kind).encode(), output_width=720, output_height=360)
        image = Image.open(io.BytesIO(png)).convert('RGB')
        image.save(os.path.join(OUT, f'{kind}.jpg'), quality=84, progressive=True)
    badge = cairosvg.svg2png(bytestring=badge_svg().encode(), output_width=96, output_height=96)
    with open(os.path.join(ROOT, 'public', 'badge-96.png'), 'wb') as f:
        f.write(badge)
    print(f'wrote {len(food_art.KINDS)} pictures in public/notify and public/badge-96.png')


if __name__ == '__main__':
    main()
