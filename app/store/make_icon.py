"""El Reproductor's icon: a vinyl record with a play button on its label, on a diagonal green, drawn at 4x and
scaled down.
  python make_icon.py <assets dir> <store dir> [<web public dir>] [<desktop app-icon.png>]
Writes the app's icon, the adaptive icon (foreground, background and monochrome), the splash, the Play Store's 512 px
icon and source and, if given, the page's favicon and the desktop app's source icon (`npx tauri icon` makes the rest)."""
import sys
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter

S = 4
N = 1024 * S
OUT = Path(sys.argv[1])
PLAY = Path(sys.argv[2])
WEB = Path(sys.argv[3]) if len(sys.argv) > 3 else None
DESKTOP = Path(sys.argv[4]) if len(sys.argv) > 4 else None

GREEN = (31, 184, 102)          # #1fb866, the app's colour (the splash, the adaptive icon's fallback)
G_LIGHT = (52, 214, 128)
G_DARK = (14, 128, 84)
DISC = (20, 32, 27, 255)
GROOVE = (52, 70, 62, 255)
LABEL = (236, 255, 244, 255)
WHITE = (255, 255, 255, 255)

# the disc's radius, as a share of the icon's side: on the full icon, and inside the adaptive icon's canvas (whose
# middle 2/3 is what launchers show: the same share of what is seen)
FULL_R = 0.36
ADAPTIVE_R = FULL_R * 2 / 3


def background():
    """top-left light to bottom-right dark, with a soft light at the top left"""
    g = Image.new('RGB', (256, 256))
    px = g.load()
    for y in range(256):
        for x in range(256):
            t = (x + y) / 510
            px[x, y] = tuple(int(G_LIGHT[i] + (G_DARK[i] - G_LIGHT[i]) * t) for i in range(3))
    g = g.resize((N, N), Image.BICUBIC).convert('RGBA')
    glow = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    r = N * 0.42
    ImageDraw.Draw(glow).ellipse([N * 0.18 - r, N * 0.14 - r, N * 0.18 + r, N * 0.14 + r], fill=(255, 255, 255, 46))
    g.alpha_composite(glow.filter(ImageFilter.GaussianBlur(N * 0.12)))
    return g


def triangle(d, c, size, fill):
    """a play triangle with rounded corners, centred on its area at c"""
    cx, cy = c
    h = size
    w = h * 0.88
    pts = [(cx - w * 0.38, cy - h / 2), (cx - w * 0.38, cy + h / 2), (cx + w * 0.62, cy)]
    r = size * 0.09
    mx = sum(p[0] for p in pts) / 3
    my = sum(p[1] for p in pts) / 3
    inner = []
    for x, y in pts:
        dx, dy = mx - x, my - y
        l = (dx * dx + dy * dy) ** 0.5
        inner.append((x + dx / l * r * 2, y + dy / l * r * 2))
    d.polygon(inner, fill=fill)
    d.line(inner + [inner[0]], fill=fill, width=int(r * 2), joint='curve')
    for x, y in inner:
        d.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def disc(R):
    """the record of radius R (in px of the N canvas), centred, on transparent"""
    c = N / 2
    k = R / (N * FULL_R)                  # its size against the full icon's
    layer = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse([c - R, c - R, c + R, c + R], fill=DISC)
    for share in (0.917, 0.833, 0.75, 0.667):
        r = R * share
        d.ellipse([c - r, c - r, c + r, c + r], outline=GROOVE, width=max(1, int(N * 0.004 * k)))
    shine = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shine)
    sd.pieslice([c - R, c - R, c + R, c + R], 200, 245, fill=(255, 255, 255, 38))
    sd.pieslice([c - R, c - R, c + R, c + R], 20, 65, fill=(255, 255, 255, 24))
    layer.alpha_composite(shine.filter(ImageFilter.GaussianBlur(N * 0.01 * k)))
    mask = Image.new('L', (N, N), 0)
    ImageDraw.Draw(mask).ellipse([c - R, c - R, c + R, c + R], fill=255)
    layer.putalpha(ImageChops.multiply(layer.getchannel('A'), mask))
    d = ImageDraw.Draw(layer)
    lr = R * 0.417
    d.ellipse([c - lr, c - lr, c + lr, c + lr], fill=LABEL)
    triangle(d, (c + R * 0.033, c), R * 0.36, G_DARK + (255,))
    return layer


def shadowed(layer, k=1.0):
    a = layer.getchannel('A').point(lambda v: v * 110 // 255)
    sh = Image.new('RGBA', layer.size, (0, 40, 20, 0))
    sh.putalpha(a)
    sh = sh.filter(ImageFilter.GaussianBlur(N * 0.022 * k))
    out = Image.new('RGBA', layer.size, (0, 0, 0, 0))
    out.alpha_composite(sh, (0, int(N * 0.012 * k)))
    out.alpha_composite(layer)
    return out


def monochrome(R):
    """Android's themed icon (only its shape counts): the disc with its label cut out and the play inside it"""
    c = N / 2
    layer = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse([c - R, c - R, c + R, c + R], fill=WHITE)
    lr = R * 0.417
    d.ellipse([c - lr, c - lr, c + lr, c + lr], fill=(0, 0, 0, 0))
    gw = max(1, int(R * 0.03))
    r = R * 0.75
    d.ellipse([c - r, c - r, c + r, c + r], outline=(0, 0, 0, 0), width=gw)
    triangle(d, (c + R * 0.033, c), R * 0.36, WHITE)
    return layer


def down(img, size):
    return img.resize((size, size), Image.LANCZOS)


OUT.mkdir(parents=True, exist_ok=True)
PLAY.mkdir(parents=True, exist_ok=True)

full = background()
full.alpha_composite(shadowed(disc(N * FULL_R)))
down(full, 1024).save(OUT / 'icon.png')
down(full, 1024).convert('RGB').save(PLAY / 'icono-fuente.png')
down(full, 512).convert('RGB').save(PLAY / 'icono-512.png')

down(shadowed(disc(N * ADAPTIVE_R), 2 / 3), 1024).save(OUT / 'adaptive-icon.png')
down(background(), 1024).save(OUT / 'adaptive-background.png')
down(monochrome(N * ADAPTIVE_R), 1024).save(OUT / 'adaptive-monochrome.png')

splash = Image.new('RGBA', (N, N), (0, 0, 0, 0))
r = N * 0.46
mask = Image.new('L', (N, N), 0)
ImageDraw.Draw(mask).rounded_rectangle([N / 2 - r, N / 2 - r, N / 2 + r, N / 2 + r], radius=r * 0.45, fill=255)
splash.paste(background(), (0, 0), mask)
splash.alpha_composite(shadowed(disc(N * FULL_R * 0.92 * 0.92)))
down(splash, 1024).save(OUT / 'splash-icon.png')

if WEB:
    down(full, 32).save(WEB / 'favicon.png')
if DESKTOP:
    # Windows shows it as is (no mask): the rounded square, as the splash
    down(splash, 1024).save(DESKTOP)
print('ok')
