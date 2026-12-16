# Food drawings for Wahh! Zaika, used where a restaurant or dish has no photo.
# Each is SVG inside a 160x120 box; "__ID__" is replaced per picture so gradient ids never clash.
# After editing, run: python3 scripts/make-food-art.py
import math, random

def shadow(cx, cy, rx, ry, o=0.45):
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="url(#__ID__sh)" opacity="{o}"/>'

def steam(x, y, s=1.0):
    return (f'<g opacity="0.75" fill="none" stroke="url(#__ID__st)" stroke-linecap="round" stroke-width="{3*s}">'
            f'<path d="M{x} {y}c{-5*s} {-5*s} {5*s} {-9*s} 0 {-15*s}c{-4*s} {-4*s} {3*s} {-7*s} 0 {-11*s}"/>'
            f'<path d="M{x+11*s} {y+3*s}c{-5*s} {-5*s} {5*s} {-9*s} 0 {-15*s}"/></g>')

def leaf(x, y, r, s=1.0, c1='#3f9b3a', c2='#2b7a2a'):
    return (f'<g transform="translate({x} {y}) rotate({r}) scale({s})"><path d="M0 0c3-5 10-6 13-2-3 5-10 6-13 2z" fill="{c1}"/>'
            f'<path d="M1 0c4-1 8-1 11-2" stroke="{c2}" stroke-width="0.8" fill="none"/></g>')

def gloss(x, y, rx, ry, r=-20, o=0.55):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" transform="rotate({r} {x} {y})" fill="#fff" opacity="{o}"/>'

COMMON = '''
<radialGradient id="__ID__sh"><stop offset="0" stop-color="#1a0d06" stop-opacity="0.9"/><stop offset="1" stop-color="#1a0d06" stop-opacity="0"/></radialGradient>
<linearGradient id="__ID__st" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0.9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="__ID__plate" cx="0.45" cy="0.4" r="0.6"><stop offset="0" stop-color="#ffffff"/><stop offset="0.8" stop-color="#f3eee8"/><stop offset="1" stop-color="#d9d0c6"/></radialGradient>
<linearGradient id="__ID__steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f6f7"/><stop offset="0.45" stop-color="#b9c1c6"/><stop offset="0.7" stop-color="#e6eaec"/><stop offset="1" stop-color="#8e989e"/></linearGradient>
<linearGradient id="__ID__copper" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7a3416"/><stop offset="0.35" stop-color="#d4733a"/><stop offset="0.55" stop-color="#f0a06a"/><stop offset="1" stop-color="#7a3416"/></linearGradient>
'''

# Backdrops: light centre, warm edge, like a spotlit table.
BACK = {
  'biryani': ('#6b3a22', '#2a140b'), 'pizza': ('#7a4a2a', '#2b160c'), 'burger': ('#f4b860', '#c8701f'),
  'dosa': ('#3c4a3e', '#17201a'), 'idli': ('#40503f', '#18221a'), 'noodles': ('#c0392b', '#6e1a11'),
  'thali': ('#8a4b26', '#33190c'), 'curry': ('#5a2d1a', '#1f0e07'), 'salad': ('#f2e6c9', '#cfb98a'),
  'dessert': ('#f6c6c0', '#d57f78'), 'drink': ('#ffd27a', '#e59a1c'), 'chai': ('#c98d5a', '#6e3d1d'),
  'snack': ('#f2c14e', '#b8741a'), 'fries': ('#2f6f9a', '#163a52'), 'bread': ('#9b5a2e', '#3d1f0e'), 'kebab': ('#7a3b1e', '#2a120a'),
}

def rice(cx, cy, rx, ry, n, colors, seed):
    rnd = random.Random(seed); out=[]
    for _ in range(n):
        a = rnd.random()*2*math.pi; d = math.sqrt(rnd.random())
        x = cx + math.cos(a)*rx*d; y = cy + math.sin(a)*ry*d
        c = rnd.choice(colors); rot = rnd.randint(-60, 60)
        out.append(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="3.2" ry="1.25" transform="rotate({rot} {x:.1f} {y:.1f})" fill="{c}"/>')
    return ''.join(out)

D = {}

D['biryani'] = f'''
<defs><radialGradient id="__ID__bir" cx="0.45" cy="0.35" r="0.7"><stop offset="0" stop-color="#ffd27a"/><stop offset="1" stop-color="#e08a1e"/></radialGradient></defs>
{shadow(80, 102, 60, 10)}
<path d="M28 60c0 22 22 38 52 38s52-16 52-38z" fill="url(#__ID__copper)"/>
<path d="M36 82c10 8 26 12 44 12s34-4 44-12" fill="none" stroke="#f6b98b" stroke-width="1.5" opacity="0.6"/>
<ellipse cx="80" cy="60" rx="54" ry="13" fill="#5a240e"/>
<ellipse cx="80" cy="58" rx="49" ry="11" fill="url(#__ID__bir)"/>
<path d="M40 58c4-16 22-26 40-26s36 10 40 26c-12 6-26 8-40 8s-28-2-40-8z" fill="url(#__ID__bir)"/>
{rice(80, 48, 36, 12, 90, ['#fff6df','#ffe9b0','#f7b733','#ffffff','#f39c12'], 3)}
<path d="M86 34c10-6 24-2 26 8 2 7-6 12-15 11-8-1-14-5-15-10z" fill="#8c3b12"/>
<path d="M90 37c7-3 15-1 17 5" stroke="#c65f22" stroke-width="2.5" fill="none" stroke-linecap="round"/>
<rect x="108" y="44" width="12" height="4" rx="2" transform="rotate(25 108 44)" fill="#f3e3c8"/>
<ellipse cx="60" cy="44" rx="9" ry="7" fill="#fff"/><ellipse cx="60" cy="45" rx="4.8" ry="4" fill="#f5a623"/>
<g stroke="#7a3a12" stroke-width="1.6" stroke-linecap="round" fill="none"><path d="M70 40q4-3 8 0"/><path d="M48 52q3 3 7 1"/><path d="M98 56q4 2 8-1"/></g>
{leaf(68, 32, -30, 1.1)}{leaf(102, 50, 20, 0.9)}{leaf(52, 54, 160, 0.8)}
{steam(70, 26, 0.9)}
'''

D['pizza'] = f'''
<defs><radialGradient id="__ID__crust" cx="0.5" cy="0.5" r="0.5"><stop offset="0.82" stop-color="#f0b55a"/><stop offset="0.93" stop-color="#d0802c"/><stop offset="1" stop-color="#a95a1b"/></radialGradient>
<radialGradient id="__ID__sauce" cx="0.45" cy="0.4" r="0.6"><stop offset="0" stop-color="#e2492b"/><stop offset="1" stop-color="#b82a16"/></radialGradient></defs>
{shadow(80, 104, 64, 9)}
<ellipse cx="80" cy="64" rx="66" ry="40" fill="#b9793f"/><ellipse cx="80" cy="62" rx="66" ry="40" fill="#d39a5c"/>
<g stroke="#b9793f" stroke-width="1" opacity="0.5"><path d="M20 55h120M18 66h124M24 77h112"/></g>
<ellipse cx="80" cy="60" rx="54" ry="32" fill="url(#__ID__crust)"/>
<ellipse cx="80" cy="60" rx="46" ry="27" fill="url(#__ID__sauce)"/>
<g fill="#ffe7a3"><path d="M50 52c6-6 16-4 18 2s-6 10-12 9-9-6-6-11z"/><path d="M84 40c8-3 16 2 15 8s-9 8-15 5-6-10 0-13z"/><path d="M96 66c6-3 14 0 14 6s-8 9-14 7-6-10 0-13z"/><path d="M62 70c5-2 12 1 12 6s-7 8-12 6-5-10 0-12z"/></g>
<g fill="#a51d10"><circle cx="70" cy="45" r="5.5"/><circle cx="108" cy="52" r="5.5"/><circle cx="82" cy="74" r="5.5"/><circle cx="56" cy="62" r="4.8"/></g>
<g fill="#6e130a" opacity="0.6"><circle cx="69" cy="44" r="1"/><circle cx="72" cy="47" r="0.9"/><circle cx="107" cy="51" r="1"/><circle cx="83" cy="75" r="1"/></g>
<g fill="none" stroke="#2b2b2b" stroke-width="1.8"><circle cx="82" cy="58" r="2.4"/><circle cx="118" cy="64" r="2.2"/><circle cx="44" cy="64" r="2.2"/></g>
{leaf(78, 56, -20, 1.0, '#2f8f3a')}{leaf(96, 44, 40, 0.9, '#2f8f3a')}{leaf(58, 76, 10, 0.9, '#2f8f3a')}
{gloss(70, 50, 14, 4, -20, 0.25)}
'''

D['burger'] = f'''
<defs><radialGradient id="__ID__bun" cx="0.4" cy="0.3" r="0.8"><stop offset="0" stop-color="#f6b25e"/><stop offset="0.7" stop-color="#d27a25"/><stop offset="1" stop-color="#a8561a"/></radialGradient>
<linearGradient id="__ID__patty" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6b3015"/><stop offset="1" stop-color="#3d170a"/></linearGradient></defs>
{shadow(80, 106, 46, 7, 0.6)}
<path d="M40 88h80c0 9-8 14-18 14H58c-10 0-18-5-18-14z" fill="url(#__ID__bun)"/>
<rect x="36" y="74" width="88" height="15" rx="7.5" fill="url(#__ID__patty)"/>
<g fill="#2a0f05" opacity="0.5"><circle cx="50" cy="80" r="1.2"/><circle cx="66" cy="84" r="1.2"/><circle cx="88" cy="79" r="1.2"/><circle cx="108" cy="83" r="1.2"/></g>
<path d="M38 74h84l-6 5-6-3-7 8-6-6-9 9-6-8-8 7-6-7-7 6-6-6-7 4z" fill="#ffc72c"/>
<path d="M34 68c6 4 10-2 16 2s10-3 16 1 10-3 16 1 10-3 16 1 10-3 16 1c3 2 4 4 4 6H32c0-4 1-7 2-11z" fill="#5fb336"/>
<rect x="42" y="64" width="34" height="7" rx="3.5" fill="#e23b2a"/><rect x="80" y="64" width="36" height="7" rx="3.5" fill="#d6311f"/>
<path d="M36 62c0-24 20-38 44-38s44 14 44 38c0 3-2 5-5 5H41c-3 0-5-2-5-5z" fill="url(#__ID__bun)"/>
<g fill="#fff3d1"><ellipse cx="62" cy="38" rx="2.2" ry="1.2" transform="rotate(-20 62 38)"/><ellipse cx="78" cy="33" rx="2.2" ry="1.2"/><ellipse cx="95" cy="37" rx="2.2" ry="1.2" transform="rotate(20 95 37)"/><ellipse cx="70" cy="48" rx="2.2" ry="1.2" transform="rotate(10 70 48)"/><ellipse cx="88" cy="46" rx="2.2" ry="1.2" transform="rotate(-15 88 46)"/><ellipse cx="104" cy="50" rx="2.2" ry="1.2" transform="rotate(25 104 50)"/><ellipse cx="54" cy="52" rx="2.2" ry="1.2" transform="rotate(-30 54 52)"/></g>
{gloss(62, 36, 12, 5, -25, 0.35)}
'''

D['dosa'] = f'''
<defs><linearGradient id="__ID__dosa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7c25a"/><stop offset="0.6" stop-color="#d88a26"/><stop offset="1" stop-color="#a85d15"/></linearGradient>
<linearGradient id="__ID__banana" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4caf50"/><stop offset="1" stop-color="#2e7d32"/></linearGradient></defs>
{shadow(80, 106, 68, 9, 0.5)}
<path d="M8 70c20-30 120-38 146-16 6 22-20 46-80 48S2 92 8 70z" fill="url(#__ID__banana)"/>
<path d="M14 78c40-12 90-18 136-20" stroke="#8bd18f" stroke-width="1.5" fill="none" opacity="0.7"/>
<g stroke="#8bd18f" stroke-width="0.7" opacity="0.5" fill="none"><path d="M40 75l-6 16M60 72l-5 20M80 70l-3 22M100 67l-2 22M120 64l-1 20"/></g>
<path d="M18 66l110-26c10-2 16 6 10 14L34 86c-10 3-22-12-16-20z" fill="url(#__ID__dosa)"/>
<path d="M24 70l108-26" stroke="#fbe0a0" stroke-width="2" opacity="0.7"/>
<g stroke="#8a4a10" stroke-width="1" opacity="0.45" fill="none"><path d="M40 70c6 2 10 0 14-3M66 63c6 2 10 0 14-3M92 57c6 2 10 0 14-3M110 52c4 1 7 0 10-2"/></g>
<ellipse cx="128" cy="47" rx="8" ry="7" fill="#f3d38a"/><ellipse cx="128" cy="47" rx="5" ry="4" fill="#c97b22" opacity="0.7"/>
<ellipse cx="46" cy="96" rx="15" ry="6" fill="#c7cdd1"/><ellipse cx="46" cy="94" rx="13" ry="5" fill="#e3591c"/>
<g fill="#ffd27a"><circle cx="42" cy="93" r="1.3"/><circle cx="49" cy="95" r="1.3"/></g><circle cx="45" cy="92" r="1.1" fill="#3f9b3a"/>
<ellipse cx="80" cy="99" rx="13" ry="5" fill="#c7cdd1"/><ellipse cx="80" cy="97.5" rx="11" ry="4" fill="#f7f3e6"/><circle cx="77" cy="97" r="1" fill="#2e7d32"/><circle cx="82" cy="98" r="0.8" fill="#222"/>
<ellipse cx="111" cy="96" rx="13" ry="5" fill="#c7cdd1"/><ellipse cx="111" cy="94.5" rx="11" ry="4" fill="#c8321d"/>
'''

D['idli'] = f'''
<defs><radialGradient id="__ID__idli" cx="0.45" cy="0.3" r="0.7"><stop offset="0" stop-color="#ffffff"/><stop offset="0.8" stop-color="#f1ead9"/><stop offset="1" stop-color="#d9ccb0"/></radialGradient>
<radialGradient id="__ID__vada" cx="0.4" cy="0.35" r="0.7"><stop offset="0" stop-color="#e9a64a"/><stop offset="1" stop-color="#9a5212"/></radialGradient>
<linearGradient id="__ID__banana" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4caf50"/><stop offset="1" stop-color="#2e7d32"/></linearGradient></defs>
{shadow(80, 106, 68, 9, 0.5)}
<path d="M8 72c20-32 122-40 146-18 6 24-20 48-80 50S2 94 8 72z" fill="url(#__ID__banana)"/>
<path d="M14 80c40-12 90-18 136-20" stroke="#8bd18f" stroke-width="1.5" fill="none" opacity="0.7"/>
<ellipse cx="50" cy="66" rx="20" ry="12" fill="url(#__ID__idli)"/><ellipse cx="50" cy="62" rx="14" ry="4" fill="#fff" opacity="0.6"/>
<ellipse cx="78" cy="58" rx="20" ry="12" fill="url(#__ID__idli)"/><ellipse cx="78" cy="54" rx="14" ry="4" fill="#fff" opacity="0.6"/>
<ellipse cx="66" cy="78" rx="20" ry="12" fill="url(#__ID__idli)"/><ellipse cx="66" cy="74" rx="14" ry="4" fill="#fff" opacity="0.6"/>
<ellipse cx="112" cy="66" rx="20" ry="13" fill="url(#__ID__vada)"/><ellipse cx="112" cy="65" rx="6" ry="4" fill="#4a2a10"/>
<g stroke="#ffd08a" stroke-width="1" opacity="0.6" fill="none"><path d="M98 60q5-6 12-5M118 74q6-1 9-6"/></g>
<ellipse cx="104" cy="94" rx="14" ry="5.5" fill="#c7cdd1"/><ellipse cx="104" cy="92.5" rx="12" ry="4.4" fill="#e3591c"/><circle cx="101" cy="92" r="1.2" fill="#ffd27a"/><circle cx="107" cy="93" r="1.1" fill="#3f9b3a"/>
<ellipse cx="134" cy="88" rx="12" ry="5" fill="#c7cdd1"/><ellipse cx="134" cy="86.5" rx="10" ry="4" fill="#f7f3e6"/><circle cx="132" cy="86" r="0.9" fill="#2e7d32"/>
'''

D['noodles'] = f'''
<defs><radialGradient id="__ID__bowl" cx="0.4" cy="0.2" r="0.9"><stop offset="0" stop-color="#3a3a3a"/><stop offset="1" stop-color="#0d0d0d"/></radialGradient></defs>
{shadow(80, 104, 54, 9)}
<path d="M26 58c0 24 24 42 54 42s54-18 54-42z" fill="url(#__ID__bowl)"/>
<path d="M36 74c10 12 26 18 44 18" stroke="#555" stroke-width="2" fill="none" opacity="0.6"/>
<ellipse cx="80" cy="58" rx="54" ry="13" fill="#1a1a1a"/>
<ellipse cx="80" cy="57" rx="50" ry="11" fill="#c98a2e"/>
<g fill="none" stroke-linecap="round" stroke-width="3">
<path d="M36 56c8-8 14 6 22-2s14 6 22-2 14 6 22-2 14 6 20-2" stroke="#f0c060"/>
<path d="M40 50c8-8 14 6 22-2s14 6 22-2 14 6 22-2 14 6 16-2" stroke="#e6ad45"/>
<path d="M46 44c8-8 14 6 22-2s14 6 22-2 14 6 18 0" stroke="#f5cc72"/>
<path d="M54 39c8-6 14 4 22-2s14 4 22-2" stroke="#e8b04c"/></g>
<g><rect x="56" y="40" width="10" height="5" rx="2" fill="#e53935" transform="rotate(-20 56 40)"/><rect x="92" y="46" width="10" height="5" rx="2" fill="#ff8f00" transform="rotate(25 92 46)"/>
<rect x="74" y="52" width="9" height="4" rx="2" fill="#43a047"/><rect x="104" y="54" width="9" height="4" rx="2" fill="#e53935" transform="rotate(-10 104 54)"/>
<circle cx="66" cy="54" r="2.2" fill="#7cb342"/><circle cx="86" cy="42" r="2" fill="#7cb342"/><circle cx="98" cy="58" r="2" fill="#7cb342"/></g>
<g stroke-linecap="round"><path d="M96 8l-10 44" stroke="#c9a36a" stroke-width="4"/><path d="M110 10l-18 42" stroke="#b88f55" stroke-width="4"/></g>
<path d="M88 48c-2 6 2 10 0 16M92 48c2 6-2 10 0 14" stroke="#f0c060" stroke-width="2.6" fill="none" stroke-linecap="round"/>
{steam(58, 30, 0.8)}
'''

D['thali'] = f'''
{shadow(80, 106, 66, 9)}
<ellipse cx="80" cy="62" rx="70" ry="42" fill="url(#__ID__steel)"/>
<ellipse cx="80" cy="62" rx="62" ry="36" fill="#dfe4e7"/>
<ellipse cx="80" cy="62" rx="62" ry="36" fill="none" stroke="#fff" stroke-width="1.2" opacity="0.8"/>
<g>
<ellipse cx="44" cy="46" rx="15" ry="9" fill="url(#__ID__steel)"/><ellipse cx="44" cy="45" rx="12" ry="7" fill="#f2b631"/><circle cx="41" cy="44" r="1.3" fill="#c8321d"/><circle cx="47" cy="45" r="1.1" fill="#3f9b3a"/>
<ellipse cx="78" cy="38" rx="15" ry="9" fill="url(#__ID__steel)"/><ellipse cx="78" cy="37" rx="12" ry="7" fill="#d9541e"/><rect x="72" y="34" width="5" height="4" rx="1" fill="#fff3d6"/><rect x="80" y="35" width="5" height="4" rx="1" fill="#fff3d6"/>
<ellipse cx="112" cy="46" rx="15" ry="9" fill="url(#__ID__steel)"/><ellipse cx="112" cy="45" rx="12" ry="7" fill="#5f8f2a"/><circle cx="108" cy="44" r="2" fill="#8cc152"/><circle cx="115" cy="46" r="2" fill="#f6bb42"/>
<ellipse cx="122" cy="72" rx="13" ry="8" fill="url(#__ID__steel)"/><ellipse cx="122" cy="71" rx="10.5" ry="6" fill="#fbf6ea"/><circle cx="120" cy="70" r="1" fill="#3f9b3a"/>
<ellipse cx="96" cy="80" rx="12" ry="7" fill="url(#__ID__steel)"/><circle cx="92" cy="79" r="4.6" fill="#7a2a10"/><circle cx="100" cy="79" r="4.6" fill="#8a3214"/><circle cx="91" cy="77.5" r="1.3" fill="#fff" opacity="0.5"/><circle cx="99" cy="77.5" r="1.3" fill="#fff" opacity="0.5"/>
<path d="M48 64c4-10 26-10 30 0 2 8-6 14-15 14s-17-6-15-14z" fill="#fffaf0"/>{rice(63, 68, 12, 5, 25, ['#fff','#f3ead2'], 5)}
<ellipse cx="38" cy="78" rx="18" ry="10" fill="#e9b96a"/><ellipse cx="40" cy="74" rx="18" ry="10" fill="#f4cf8a"/>
<g fill="#b06a26" opacity="0.6"><circle cx="34" cy="72" r="1.4"/><circle cx="44" cy="76" r="1.2"/><circle cx="48" cy="70" r="1.1"/></g>
<path d="M64 88c2-4 8-5 12-3l-2 4c-3-1-6-1-8 1z" fill="#3e8e2a"/><path d="M78 86l8-2 2 5c-4 1-7 1-10-3z" fill="#f4d03f"/><circle cx="70" cy="92" r="0.1"/>
</g>
'''

D['curry'] = f'''
<defs><radialGradient id="__ID__gravy" cx="0.4" cy="0.35" r="0.75"><stop offset="0" stop-color="#f08a2c"/><stop offset="0.7" stop-color="#d04a16"/><stop offset="1" stop-color="#9c2f0c"/></radialGradient></defs>
{shadow(80, 104, 60, 9)}
<path d="M14 54c-8 0-10 8-2 10M146 54c8 0 10 8 2 10" stroke="#8a3a14" stroke-width="5" fill="none" stroke-linecap="round"/>
<path d="M22 56c0 24 26 42 58 42s58-18 58-42z" fill="url(#__ID__copper)"/>
<ellipse cx="80" cy="56" rx="58" ry="15" fill="#6b2a10"/>
<ellipse cx="80" cy="55" rx="53" ry="12.5" fill="url(#__ID__gravy)"/>
<path d="M50 54c10-6 20 4 30-2s20 4 28-2" stroke="#fff4e0" stroke-width="3.5" fill="none" stroke-linecap="round" opacity="0.9"/>
<g><rect x="56" y="46" width="11" height="9" rx="2" fill="#fff1d2" transform="rotate(-12 56 46)"/><rect x="88" y="44" width="11" height="9" rx="2" fill="#ffeac0" transform="rotate(10 88 44)"/><rect x="100" y="54" width="10" height="8" rx="2" fill="#fff1d2" transform="rotate(-6 100 54)"/><rect x="70" y="56" width="10" height="8" rx="2" fill="#ffeac0"/>
<g fill="#c97a2a" opacity="0.5"><rect x="58" y="48" width="4" height="2" rx="1"/><rect x="91" y="47" width="4" height="2" rx="1"/></g></g>
{leaf(76, 44, -20, 0.9)}{leaf(108, 50, 30, 0.8)}{leaf(48, 56, 170, 0.8)}
{gloss(64, 50, 10, 2.5, -8, 0.4)}
{steam(64, 34, 0.9)}
'''

D['salad'] = f'''
<defs><radialGradient id="__ID__bowlw" cx="0.4" cy="0.2" r="0.9"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d8d2c8"/></radialGradient></defs>
{shadow(80, 104, 56, 9, 0.35)}
<path d="M24 58c0 24 25 42 56 42s56-18 56-42z" fill="url(#__ID__bowlw)"/>
<ellipse cx="80" cy="58" rx="56" ry="13" fill="#eae4da"/>
<g><path d="M32 58c4-18 18-22 28-16-6-10 14-18 22-8 6-10 24-6 24 6 12-4 22 6 20 18z" fill="#6ab04c"/>
<path d="M40 56c6-10 16-12 22-6M70 46c6-6 14-6 18 2M96 50c6-4 14-2 16 6" stroke="#4a8a30" stroke-width="2" fill="none"/>
<path d="M44 60c6-6 14-4 18 0" fill="#a3d977"/></g>
<g><circle cx="58" cy="50" r="6" fill="#e53935"/><circle cx="56" cy="48" r="1.6" fill="#fff" opacity="0.6"/>
<circle cx="98" cy="46" r="6" fill="#e53935"/><circle cx="96" cy="44" r="1.6" fill="#fff" opacity="0.6"/>
<circle cx="80" cy="56" r="5" fill="#ff7043"/>
<ellipse cx="72" cy="42" rx="7" ry="5" fill="#d7f0b8" stroke="#5aa03a" stroke-width="1.6"/><ellipse cx="112" cy="56" rx="7" ry="5" fill="#d7f0b8" stroke="#5aa03a" stroke-width="1.6"/>
<g fill="#ffd54f"><circle cx="66" cy="58" r="2.2"/><circle cx="70" cy="60" r="2.2"/><circle cx="90" cy="60" r="2.2"/><circle cx="104" cy="62" r="2.2"/></g>
<g fill="#fff8e1"><rect x="84" y="44" width="7" height="6" rx="1.5"/><rect x="46" y="56" width="7" height="6" rx="1.5"/></g></g>
'''

D['dessert'] = f'''
<defs><linearGradient id="__ID__choc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6b3520"/><stop offset="1" stop-color="#3e1c0f"/></linearGradient>
<linearGradient id="__ID__ganache" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a160a"/><stop offset="0.5" stop-color="#5e2a14"/><stop offset="1" stop-color="#2e1208"/></linearGradient></defs>
{shadow(80, 104, 58, 8, 0.4)}
<ellipse cx="80" cy="94" rx="60" ry="13" fill="url(#__ID__plate)"/>
<path d="M34 54l70-22 24 18v38H34z" fill="url(#__ID__choc)"/>
<path d="M34 64h94v6H34zM34 78h94v6H34z" fill="#f7e3c4"/>
<path d="M128 50v38l-24-4V32z" fill="#4a2312" opacity="0.6"/>
<path d="M34 54l70-22 24 18-94 4z" fill="url(#__ID__ganache)"/>
<path d="M34 54h94v4c-4 0-4 8-8 8s-4-6-8-6-4 10-8 10-4-8-8-8-4 5-8 5-4-7-8-7-4 9-8 9-4-6-8-6-4 4-8 4-4-5-8-5-4 3-6 3z" fill="url(#__ID__ganache)"/>
{gloss(70, 44, 16, 2.4, -17, 0.35)}
<path d="M86 34c-2-8 4-14 12-12 6 2 6 10 0 14-4 2-10 2-12-2z" fill="#fffaf0"/>
<circle cx="96" cy="24" r="7" fill="#c62828"/><circle cx="94" cy="22" r="2" fill="#fff" opacity="0.6"/>
<path d="M97 17c2-6 6-9 10-10" stroke="#3e7d2a" stroke-width="1.8" fill="none" stroke-linecap="round"/>
<g fill="#f5c26b"><circle cx="50" cy="96" r="1.4"/><circle cx="118" cy="98" r="1.4"/><circle cx="60" cy="100" r="1.2"/></g>
'''

D['drink'] = f'''
<defs><linearGradient id="__ID__glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.3" stop-color="#fff" stop-opacity="0.15"/><stop offset="1" stop-color="#fff" stop-opacity="0.4"/></linearGradient>
<linearGradient id="__ID__shake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb74d"/><stop offset="1" stop-color="#f57c00"/></linearGradient></defs>
{shadow(80, 108, 30, 6, 0.5)}
<path d="M56 30h48l-6 74c0 3-3 5-6 5H68c-3 0-6-2-6-5z" fill="url(#__ID__shake)"/>
<path d="M58 40h44" stroke="#ffe0b2" stroke-width="2" opacity="0.7"/>
<path d="M54 30c0-12 10-18 26-18s26 6 26 18c0 4-4 6-8 4-6 4-12 2-18 4-6-2-12 0-18-4-4 2-8 0-8-4z" fill="#fffaf2"/>
<path d="M70 22c4-4 12-4 16 0" stroke="#fff" stroke-width="2" fill="none" opacity="0.8"/>
<path d="M66 20c6 4 10 0 14 4s10 0 14 4" stroke="#7b3a14" stroke-width="2" fill="none" stroke-linecap="round"/>
<path d="M92 14l14-14" stroke="#e53935" stroke-width="5" stroke-linecap="round"/><path d="M95 11l3-3" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
<circle cx="74" cy="8" r="4.2" fill="#ffca28"/>{leaf(76, 8, -30, 0.9)}
<path d="M56 30h48l-6 74c0 3-3 5-6 5H68c-3 0-6-2-6-5z" fill="url(#__ID__glass)"/>
<g fill="#fff" opacity="0.7"><circle cx="64" cy="58" r="1.4"/><circle cx="66" cy="70" r="1.1"/><circle cx="96" cy="62" r="1.3"/><circle cx="94" cy="84" r="1.1"/></g>
<rect x="60" y="44" width="4" height="50" rx="2" fill="#fff" opacity="0.45"/>
'''

D['chai'] = f'''
<defs><linearGradient id="__ID__kulhad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8a3a1a"/><stop offset="0.4" stop-color="#c8643a"/><stop offset="1" stop-color="#7a3114"/></linearGradient></defs>
{shadow(78, 104, 44, 7, 0.5)}
<ellipse cx="78" cy="98" rx="42" ry="9" fill="#e9dccb"/><ellipse cx="78" cy="96" rx="34" ry="6" fill="#d8c8b3"/>
<path d="M52 46h52l-6 46c0 4-3 6-7 6H65c-4 0-7-2-7-6z" fill="url(#__ID__kulhad)"/>
<path d="M56 60c14 4 30 4 46 0" stroke="#e08a5a" stroke-width="1.4" fill="none" opacity="0.6"/>
<ellipse cx="78" cy="46" rx="26" ry="6.5" fill="#a64a22"/>
<ellipse cx="78" cy="46" rx="22.5" ry="5" fill="#c58a52"/>
<ellipse cx="74" cy="45" rx="10" ry="2.2" fill="#e8c69a" opacity="0.8"/>
<g transform="translate(116 82) rotate(-12)"><rect x="-14" y="-8" width="28" height="16" rx="3" fill="#e8b866"/><g fill="#b9772a"><circle cx="-8" cy="-3" r="1.2"/><circle cx="0" cy="-3" r="1.2"/><circle cx="8" cy="-3" r="1.2"/><circle cx="-4" cy="3" r="1.2"/><circle cx="4" cy="3" r="1.2"/></g></g>
<g transform="translate(36 86) rotate(14)"><rect x="-13" y="-7" width="26" height="14" rx="3" fill="#f0c779"/><g fill="#b9772a"><circle cx="-6" cy="-2" r="1.1"/><circle cx="2" cy="-2" r="1.1"/><circle cx="-2" cy="3" r="1.1"/><circle cx="6" cy="3" r="1.1"/></g></g>
{steam(70, 36, 1.0)}
'''

D['snack'] = f'''
<defs><linearGradient id="__ID__samosa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6c66b"/><stop offset="0.7" stop-color="#d98a2b"/><stop offset="1" stop-color="#a95e16"/></linearGradient></defs>
{shadow(80, 104, 62, 9, 0.45)}
<ellipse cx="80" cy="78" rx="66" ry="24" fill="url(#__ID__plate)"/>
<ellipse cx="80" cy="78" rx="56" ry="19" fill="#f6efe6"/>
<path d="M40 82l22-46 24 46z" fill="url(#__ID__samosa)"/>
<path d="M76 84l26-50 26 50z" fill="url(#__ID__samosa)"/>
<g stroke="#9a5212" stroke-width="1.2" opacity="0.6" fill="none"><path d="M44 80q20-6 40 0M80 82q22-6 46 0"/></g>
<g fill="#7a3f0c" opacity="0.35"><circle cx="58" cy="60" r="1.2"/><circle cx="66" cy="70" r="1.2"/><circle cx="100" cy="58" r="1.2"/><circle cx="108" cy="70" r="1.2"/><circle cx="94" cy="72" r="1.2"/></g>
{gloss(56, 52, 6, 2, -60, 0.45)}{gloss(98, 50, 6, 2, -60, 0.45)}
<ellipse cx="38" cy="96" rx="11" ry="4.5" fill="#d1d6d9"/><ellipse cx="38" cy="95" rx="9" ry="3.4" fill="#3f9b3a"/>
<ellipse cx="124" cy="96" rx="11" ry="4.5" fill="#d1d6d9"/><ellipse cx="124" cy="95" rx="9" ry="3.4" fill="#8e2a12"/>
{leaf(84, 92, -10, 0.8)}
'''

D['fries'] = f'''
<defs><linearGradient id="__ID__fry" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffd54f"/><stop offset="0.5" stop-color="#ffe082"/><stop offset="1" stop-color="#f9a825"/></linearGradient></defs>
{shadow(76, 106, 46, 7, 0.55)}
<g>
<rect x="48" y="18" width="8" height="56" rx="2" fill="url(#__ID__fry)" transform="rotate(-12 52 46)"/>
<rect x="60" y="12" width="8" height="60" rx="2" fill="url(#__ID__fry)" transform="rotate(-4 64 42)"/>
<rect x="72" y="10" width="8" height="62" rx="2" fill="url(#__ID__fry)" transform="rotate(3 76 41)"/>
<rect x="84" y="14" width="8" height="58" rx="2" fill="url(#__ID__fry)" transform="rotate(10 88 43)"/>
<rect x="94" y="22" width="8" height="50" rx="2" fill="url(#__ID__fry)" transform="rotate(16 98 47)"/>
<rect x="66" y="20" width="8" height="54" rx="2" fill="url(#__ID__fry)" transform="rotate(-18 70 47)"/>
<g fill="#e09a1c" opacity="0.6"><rect x="61" y="12" width="7" height="3" rx="1.5" transform="rotate(-4 64 42)"/><rect x="73" y="10" width="7" height="3" rx="1.5" transform="rotate(3 76 41)"/></g></g>
<path d="M44 52h64l-8 52H52z" fill="#d62828"/>
<path d="M44 52h64l-1.5 10H45.5z" fill="#b71c1c"/>
<path d="M60 52l4 52M76 52v52M92 52l-4 52" stroke="#fff" stroke-width="5" opacity="0.9"/>
<circle cx="76" cy="80" r="11" fill="#fff4e0"/><path d="M70 80c2-6 10-6 12 0-2 5-10 5-12 0z" fill="#f59e0b"/><path d="M72 84q4 3 8 0" stroke="#3b1f14" stroke-width="1.6" fill="none" stroke-linecap="round"/>
<ellipse cx="126" cy="98" rx="14" ry="6" fill="#e0e0e0"/><ellipse cx="126" cy="96.5" rx="12" ry="4.6" fill="#c62828"/>{gloss(122, 95, 4, 1.2, 0, 0.5)}
'''

D['bread'] = f'''
<defs><radialGradient id="__ID__naan" cx="0.4" cy="0.35" r="0.8"><stop offset="0" stop-color="#ffe2a8"/><stop offset="0.7" stop-color="#f2c06a"/><stop offset="1" stop-color="#cf8b34"/></radialGradient>
<linearGradient id="__ID__basket" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c78a4a"/><stop offset="1" stop-color="#7a4a1e"/></linearGradient></defs>
{shadow(80, 106, 60, 8, 0.5)}
<path d="M22 64h116l-10 34c-1 4-5 6-9 6H41c-4 0-8-2-9-6z" fill="url(#__ID__basket)"/>
<g stroke="#5e3612" stroke-width="1.2" opacity="0.5" fill="none"><path d="M26 74h108M29 84h102M32 94h96"/><path d="M40 64l4 40M60 64l2 40M80 64v40M100 64l-2 40M120 64l-4 40"/></g>
<path d="M34 68C30 44 52 26 70 28c10 1 14 10 10 22-4 12-20 18-46 18z" fill="url(#__ID__naan)"/>
<path d="M70 70c-4-26 14-46 34-46 14 0 20 12 14 26-6 14-24 20-48 20z" fill="url(#__ID__naan)"/>
<path d="M96 70c2-20 16-34 30-32 10 2 12 12 6 22-6 8-18 10-36 10z" fill="url(#__ID__naan)"/>
<g fill="#7a3d12" opacity="0.7"><ellipse cx="52" cy="44" rx="3.6" ry="2.2"/><ellipse cx="62" cy="56" rx="3" ry="1.8"/><ellipse cx="90" cy="36" rx="3.6" ry="2.2"/><ellipse cx="100" cy="52" rx="3" ry="1.8"/><ellipse cx="86" cy="58" rx="2.6" ry="1.6"/><ellipse cx="120" cy="50" rx="3" ry="1.8"/></g>
<g fill="#4a220a" opacity="0.45"><circle cx="46" cy="54" r="1.1"/><circle cx="96" cy="44" r="1.1"/><circle cx="110" cy="58" r="1"/></g>
<path d="M92 40c3-3 9-3 11 1 1 3-3 5-6 4-3 0-6-2-5-5z" fill="#fff4c2"/>
{leaf(56, 40, -30, 0.7)}{leaf(106, 34, 20, 0.7)}{leaf(118, 58, 150, 0.6)}
{steam(86, 20, 0.8)}
'''


D['kebab'] = f'''
<defs><linearGradient id="__ID__sizzler" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3a3a"/><stop offset="1" stop-color="#0f0f0f"/></linearGradient>
<radialGradient id="__ID__tikka" cx="0.4" cy="0.35" r="0.7"><stop offset="0" stop-color="#f08a3c"/><stop offset="0.7" stop-color="#c9461a"/><stop offset="1" stop-color="#8a2a0c"/></radialGradient></defs>
{shadow(80, 104, 64, 9, 0.55)}
<rect x="14" y="58" width="132" height="40" rx="18" fill="#5a3418"/>
<rect x="18" y="50" width="124" height="44" rx="20" fill="url(#__ID__sizzler)"/>
<rect x="24" y="54" width="112" height="34" rx="16" fill="#1c1c1c"/>
<g fill="#f3e9d2" opacity="0.9"><ellipse cx="40" cy="74" rx="9" ry="4" fill="none" stroke="#efe3c8" stroke-width="2.2"/><ellipse cx="118" cy="78" rx="8" ry="3.6" fill="none" stroke="#efe3c8" stroke-width="2.2"/></g>
<path d="M22 58l120-20" stroke="#c9c9c9" stroke-width="2.4" stroke-linecap="round"/>
<path d="M24 78l118-18" stroke="#c9c9c9" stroke-width="2.4" stroke-linecap="round"/>
<g>
<rect x="38" y="46" width="16" height="13" rx="4" fill="url(#__ID__tikka)" transform="rotate(-10 46 52)"/>
<rect x="60" y="42" width="16" height="13" rx="4" fill="url(#__ID__tikka)" transform="rotate(-10 68 48)"/>
<rect x="82" y="38" width="16" height="13" rx="4" fill="url(#__ID__tikka)" transform="rotate(-10 90 44)"/>
<rect x="104" y="35" width="16" height="13" rx="4" fill="url(#__ID__tikka)" transform="rotate(-10 112 41)"/>
<rect x="56" y="64" width="15" height="12" rx="4" fill="url(#__ID__tikka)" transform="rotate(-9 63 70)"/>
<rect x="78" y="61" width="15" height="12" rx="4" fill="url(#__ID__tikka)" transform="rotate(-9 85 67)"/>
<rect x="100" y="58" width="15" height="12" rx="4" fill="url(#__ID__tikka)" transform="rotate(-9 107 64)"/>
<g fill="#3a1206" opacity="0.65"><rect x="41" y="49" width="5" height="2" rx="1"/><rect x="64" y="45" width="5" height="2" rx="1"/><rect x="86" y="41" width="5" height="2" rx="1"/><rect x="108" y="38" width="5" height="2" rx="1"/><rect x="60" y="67" width="5" height="2" rx="1"/><rect x="82" y="64" width="5" height="2" rx="1"/><rect x="104" y="61" width="5" height="2" rx="1"/></g>
<g fill="#7cb342"><rect x="55" y="49" width="5" height="7" rx="1.5" transform="rotate(-10 57 52)"/><rect x="99" y="41" width="5" height="7" rx="1.5" transform="rotate(-10 101 44)"/><rect x="73" y="66" width="4" height="6" rx="1.4"/></g>
<g fill="#ef5350"><rect x="77" y="45" width="5" height="7" rx="1.5" transform="rotate(-10 79 48)"/><rect x="95" y="63" width="4" height="6" rx="1.4"/></g>
</g>
<path d="M124 82a8 8 0 0 1 14-6z" fill="#ffd54f"/><path d="M124 82l7-4" stroke="#f9a825" stroke-width="1"/>
{leaf(34, 84, -20, 0.8)}{leaf(98, 84, 10, 0.7)}
<g opacity="0.6">{steam(58, 36, 0.8)}{steam(96, 30, 0.7)}</g>
'''

KINDS = list(D)

def svg(kind, uid='a', w=160, h=120):
    inner, outer = BACK[kind]
    body = D[kind].replace('__ID__', uid)
    common = COMMON.replace('__ID__', uid)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 160 120"><defs>{common}'
            f'<radialGradient id="{uid}bg" cx="0.5" cy="0.42" r="0.78"><stop offset="0" stop-color="{inner}"/><stop offset="1" stop-color="{outer}"/></radialGradient></defs>'
            f'<rect width="160" height="120" fill="url(#{uid}bg)"/>{body}</svg>')
