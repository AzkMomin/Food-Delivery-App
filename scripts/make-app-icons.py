"""Draws every icon from the Wahh! Zaika bowl mark: the website's favicon and
install icons, and the three phone apps' icons and splash screens.

Run from the main folder after changing colours or the logo:
    python3 scripts/make-app-icons.py
Needs: pip install cairosvg pillow

The mark is the same as src/components/Logo.tsx. Each phone app puts it on its
own background, so people can tell the apps apart on a home screen:
    customer  warm cream   (Wahh! Zaika)
    rider     chilli red   (Zaika Rider)
    partner   deep brown   (Zaika Partner)
"""
import io
import os

import cairosvg
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

RED, SAFFRON, SAFFRON_LIGHT, CREAM, BROWN, TONGUE = '#D62828', '#F59E0B', '#FBBF24', '#FFF4E0', '#3B1F14', '#E23B3B'

APPS = {
    #           background steam    rim
    'customer': (CREAM, RED, RED),
    'rider':    (RED, CREAM, CREAM),
    'partner':  (BROWN, SAFFRON, RED),
}


def bowl(steam, rim):
    """The mark in a 64 x 64 box, centred on (32, 30)."""
    return f'''
  <path d="M22 9c-5 5 5 7 0 13M32 6c-5 5 5 8 0 15M42 9c-5 5 5 7 0 13" fill="none" stroke="{steam}" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M8 29h48c0 14-10.7 25-24 25S8 43 8 29z" fill="{SAFFRON}"/>
  <path d="M12 33h40c-1 3-2 5-3.5 7H15.5C14 38 13 36 12 33z" fill="{SAFFRON_LIGHT}" opacity="0.55"/>
  <rect x="5" y="25" width="54" height="7" rx="3.5" fill="{rim}"/>
  <path d="M20 39.5q3-3.2 6 0M38 39.5q3-3.2 6 0" fill="none" stroke="{BROWN}" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M23 44.5q9 7 18 0" fill="none" stroke="{BROWN}" stroke-width="2.8" stroke-linecap="round"/>
  <path d="M36.5 46.6c1.6 3.6 6.2 3.4 6.6-.6.1-1.4-.6-2.6-1.6-3.2" fill="{TONGUE}" stroke="{BROWN}" stroke-width="1.6" stroke-linejoin="round"/>
'''


def placed(colors, size, scale):
    """The mark centred on a square of `size`, `scale` of its width."""
    _, steam, rim = colors
    unit = size * scale / 54  # the mark is 54 units wide (x 5..59)
    return f'<g transform="translate({size / 2 - 32 * unit} {size / 2 - 30 * unit}) scale({unit})">{bowl(steam, rim)}</g>'


def png(svg, width, height=None):
    data = cairosvg.svg2png(bytestring=svg.encode(), output_width=width, output_height=height or width)
    return Image.open(io.BytesIO(data)).convert('RGBA')


def square(colors, size, scale, background=True, round_=False):
    bg = colors[0]
    shape = ''
    if background:
        shape = (f'<circle cx="{size/2}" cy="{size/2}" r="{size/2}" fill="{bg}"/>' if round_
                 else f'<rect width="{size}" height="{size}" fill="{bg}"/>')
    return png(f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}">{shape}{placed(colors, size, scale)}</svg>', size)


def splash(colors, w, h):
    side = min(w, h)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}">'
           f'<rect width="{w}" height="{h}" fill="{colors[0]}"/>'
           f'<g transform="translate({(w - side) / 2} {(h - side) / 2})">{placed(colors, side, 0.32)}</g></svg>')
    return png(svg, w, h).convert('RGB')


def rounded(img, radius):
    mask = Image.new('L', img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, img.size[0] - 1, img.size[1] - 1), radius=radius, fill=255)
    img.putalpha(mask)
    return img


# Website: favicon, install icons and the small icons on the "Get the app" page.
public = os.path.join(ROOT, 'public')
c = APPS['customer']
with open(os.path.join(public, 'favicon.svg'), 'w') as f:
    f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="{CREAM}"/>'
            f'<g transform="translate(4.4 6.2) scale(0.86)">{bowl(RED, RED)}</g></svg>\n')
square(c, 192, 0.7).convert('RGB').save(os.path.join(public, 'icon-192.png'))
square(c, 512, 0.62).convert('RGB').save(os.path.join(public, 'icon-512.png'))  # also the maskable icon
square(c, 180, 0.68).convert('RGB').save(os.path.join(public, 'apple-touch-icon.png'))
os.makedirs(os.path.join(public, 'app-icons'), exist_ok=True)

for app, colors in APPS.items():
    base = os.path.join(ROOT, 'mobile', app)
    res = os.path.join(base, 'android/app/src/main/res')

    # Android launcher icons: legacy square, round, and adaptive foreground (safe zone is the middle 66%).
    for folder, px in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
        d = os.path.join(res, f'mipmap-{folder}')
        rounded(square(colors, px, 0.66), px * 0.2).save(os.path.join(d, 'ic_launcher.png'))
        square(colors, px, 0.6, round_=True).save(os.path.join(d, 'ic_launcher_round.png'))
        square(colors, round(px * 2.25), 0.46, background=False).save(os.path.join(d, 'ic_launcher_foreground.png'))
    with open(os.path.join(res, 'values/ic_launcher_background.xml'), 'w') as f:
        f.write(f'<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">{colors[0]}</color>\n</resources>\n')

    # Android splash screens, every density and orientation the template ships.
    for folder in os.listdir(res):
        file = os.path.join(res, folder, 'splash.png')
        if folder.startswith('drawable') and os.path.exists(file):
            w, h = Image.open(file).size
            splash(colors, w, h).save(file)

    # iOS: one 1024 icon (no transparency allowed) and the 2732 splash.
    assets = os.path.join(base, 'ios/App/App/Assets.xcassets')
    square(colors, 1024, 0.66).convert('RGB').save(os.path.join(assets, 'AppIcon.appiconset/AppIcon-512@2x.png'))
    big = splash(colors, 2732, 2732)
    for name in ('splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'):
        big.save(os.path.join(assets, 'Splash.imageset', name))

    square(colors, 112, 0.66).convert('RGB').save(os.path.join(public, 'app-icons', f'{app}.png'))
    print('icons done:', app)
