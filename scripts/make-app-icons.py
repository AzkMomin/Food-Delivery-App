"""Draws the app icons and splash screens for the three phone apps.

Run from the main folder after changing colours or the logo:
    python3 scripts/make-app-icons.py
Needs: pip install cairosvg pillow

Each app gets the same tiffin mark on its own colour, so riders, partners and
customers can tell the apps apart on a home screen:
    customer  leaf green   (Dabbago)
    rider     marigold     (Dabbago Rider)
    partner   dark ink     (Dabbago Partner)
"""
import io
import json
import os

import cairosvg
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

APPS = {
    #           background  lid        tiers      bottom tier handle/rods
    'customer': ('#0E7C66', '#F2A007', '#FFFFFF', '#E6F4F0', '#FFFFFF'),
    'rider':    ('#F2A007', '#17212B', '#FFFFFF', '#FFF4DC', '#17212B'),
    'partner':  ('#17212B', '#F2A007', '#3FB89A', '#0E7C66', '#E6F4F0'),
}


def tiffin(colors, size, scale):
    """The tiffin mark centred on a square of `size`, drawn `scale` of its width."""
    bg, lid, tier, bottom, line = colors
    unit = size * scale / 32  # the mark is 32 units wide (x 8..40 of the 48 favicon grid)
    ox = size / 2 - 24 * unit
    oy = size / 2 - 24.5 * unit
    g = f'transform="translate({ox} {oy}) scale({unit})"'
    return f'''<g {g}>
  <path d="M15 13v-2.5C15 6.4 19 4 24 4s9 2.4 9 6.5V13" fill="none" stroke="{line}" stroke-width="3" stroke-linecap="round"/>
  <rect x="11" y="13" width="26" height="5" rx="2.5" fill="{lid}"/>
  <rect x="13" y="19.5" width="22" height="7" rx="2.5" fill="{tier}"/>
  <rect x="13" y="28" width="22" height="7" rx="2.5" fill="{tier}"/>
  <rect x="13" y="36.5" width="22" height="8" rx="3" fill="{bottom}"/>
  <rect x="8.5" y="15" width="3" height="27" rx="1.5" fill="{line}" opacity=".85"/>
  <rect x="36.5" y="15" width="3" height="27" rx="1.5" fill="{line}" opacity=".85"/>
</g>'''


def png(svg, width, height=None):
    data = cairosvg.svg2png(bytestring=svg.encode(), output_width=width, output_height=height or width)
    return Image.open(io.BytesIO(data)).convert('RGBA')


def square(colors, size, scale, background=True, round_=False):
    bg = colors[0]
    shape = ''
    if background:
        shape = (f'<circle cx="{size/2}" cy="{size/2}" r="{size/2}" fill="{bg}"/>' if round_
                 else f'<rect width="{size}" height="{size}" fill="{bg}"/>')
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}">{shape}{tiffin(colors, size, scale)}</svg>'
    return png(svg, size)


def splash(colors, w, h):
    side = min(w, h)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}">'
           f'<rect width="{w}" height="{h}" fill="{colors[0]}"/>'
           f'<g transform="translate({(w - side) / 2} {(h - side) / 2})">{tiffin(colors, side, 0.28)}</g></svg>')
    return png(svg, w, h).convert('RGB')


def save(img, path, rgb=False):
    (img.convert('RGB') if rgb else img).save(path)


for app, colors in APPS.items():
    base = os.path.join(ROOT, 'mobile', app)
    res = os.path.join(base, 'android/app/src/main/res')

    # Android launcher icons: legacy square, round, and adaptive foreground (safe zone is the middle 66%).
    for folder, px in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
        d = os.path.join(res, f'mipmap-{folder}')
        legacy = square(colors, px, 0.54)
        mask = Image.new('L', (px, px), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, px - 1, px - 1), radius=px * 0.2, fill=255)
        legacy.putalpha(mask)
        save(legacy, os.path.join(d, 'ic_launcher.png'))
        save(square(colors, px, 0.5, round_=True), os.path.join(d, 'ic_launcher_round.png'))
        save(square(colors, round(px * 2.25), 0.4, background=False), os.path.join(d, 'ic_launcher_foreground.png'))
    with open(os.path.join(res, 'values/ic_launcher_background.xml'), 'w') as f:
        f.write(f'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">{colors[0]}</color>\n</resources>\n')

    # Android splash screens, every density and orientation the template ships.
    for folder in os.listdir(res):
        file = os.path.join(res, folder, 'splash.png')
        if folder.startswith('drawable') and os.path.exists(file):
            w, h = Image.open(file).size
            save(splash(colors, w, h), file)

    # iOS: one 1024 icon (no transparency allowed) and the 2732 splash.
    assets = os.path.join(base, 'ios/App/App/Assets.xcassets')
    save(square(colors, 1024, 0.54), os.path.join(assets, 'AppIcon.appiconset/AppIcon-512@2x.png'), rgb=True)
    big = splash(colors, 2732, 2732)
    for name in ('splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'):
        big.save(os.path.join(assets, 'Splash.imageset', name))

    # For the website's "Get the app" page and the README.
    os.makedirs(os.path.join(ROOT, 'public/app-icons'), exist_ok=True)
    save(square(colors, 112, 0.54), os.path.join(ROOT, 'public/app-icons', f'{app}.png'), rgb=True)
    print('icons done:', app)
