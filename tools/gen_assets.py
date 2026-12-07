#!/usr/bin/env python3
"""Generate FitBack demo assets: garment illustrations, a demo model photo,
and pre-composited simulated try-on results for demo mode.

All artwork is original flat illustration drawn with PIL — no real-person
photos are used (hackathon rules require consenting adults only).
"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets")
GDIR = os.path.join(OUT, "garments")
RDIR = os.path.join(OUT, "demo-results")
os.makedirs(GDIR, exist_ok=True)
os.makedirs(RDIR, exist_ok=True)


def shade(hexcolor, f):
    h = hexcolor.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return tuple(max(0, min(255, int(c * f))) for c in (r, g, b))


# ---------------------------------------------------------------- garments
# Torso garments are drawn on a 500x560 canvas aligned to the model torso;
# dresses on 500x760. Paste origin on the model canvas is fixed (see below).

def base_torso():
    img = Image.new("RGBA", (500, 560), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def tshirt(color, stripe=None):
    img, d = base_torso()
    body = [(150, 90), (90, 130), (60, 250), (130, 270), (140, 520),
            (360, 520), (370, 270), (440, 250), (410, 130), (350, 90),
            (310, 70), (250, 95), (190, 70)]
    d.polygon(body, fill=shade(color, 1.0))
    if stripe:
        for y in range(160, 500, 56):
            d.rectangle([138, y, 362, y + 24], fill=shade(stripe, 1.0))
        # re-draw sleeves stripes roughly
        for y in (170, 226):
            d.rectangle([70, y, 128, y + 20], fill=shade(stripe, 1.0))
            d.rectangle([372, y, 430, y + 20], fill=shade(stripe, 1.0))
    d.arc([195, 55, 305, 130], 0, 180, fill=shade(color, 0.72), width=10)
    d.line([140, 520, 360, 520], fill=shade(color, 0.8), width=6)
    return img


def hoodie(color):
    img, d = base_torso()
    body = [(150, 110), (85, 150), (55, 300), (125, 320), (135, 520),
            (365, 520), (375, 320), (445, 300), (415, 150), (350, 110)]
    d.polygon(body, fill=shade(color, 1.0))
    d.ellipse([185, 40, 315, 150], fill=shade(color, 0.88))          # hood
    d.ellipse([205, 62, 295, 140], fill=shade(color, 0.7))
    d.rectangle([185, 420, 315, 505], outline=shade(color, 0.75), width=6)  # pocket
    d.line([243, 130, 243, 175], fill=shade(color, 0.6), width=5)     # drawstrings
    d.line([257, 130, 257, 175], fill=shade(color, 0.6), width=5)
    d.line([135, 520, 365, 520], fill=shade(color, 0.8), width=8)
    return img


def jacket(color, lapel="#dddddd"):
    img, d = base_torso()
    body = [(150, 90), (88, 132), (58, 280), (128, 300), (138, 530),
            (362, 530), (372, 300), (442, 280), (412, 132), (350, 90),
            (300, 66), (250, 110), (200, 66)]
    d.polygon(body, fill=shade(color, 1.0))
    d.polygon([(200, 66), (250, 110), (250, 530), (205, 530), (215, 200)],
              fill=shade(lapel, 1.0))
    d.polygon([(300, 66), (250, 110), (250, 530), (295, 530), (285, 200)],
              fill=shade(lapel, 0.92))
    for y in (250, 320, 390, 460):                                     # buttons
        d.ellipse([292, y, 304, y + 12], fill="#c9a227")
    d.rectangle([150, 380, 205, 420], outline=shade(color, 0.7), width=5)
    d.rectangle([295, 380, 350, 420], outline=shade(color, 0.7), width=5)
    return img


def coat(color):
    img, d = base_torso()
    body = [(150, 90), (85, 135), (52, 300), (125, 322), (132, 545),
            (368, 545), (375, 322), (448, 300), (415, 135), (350, 90),
            (305, 64), (250, 108), (195, 64)]
    d.polygon(body, fill=shade(color, 1.0))
    d.polygon([(195, 64), (250, 108), (228, 260), (190, 250)], fill=shade(color, 0.85))
    d.polygon([(305, 64), (250, 108), (272, 260), (310, 250)], fill=shade(color, 0.8))
    d.line([250, 108, 250, 545], fill=shade(color, 0.72), width=5)
    d.rectangle([140, 330, 360, 352], fill=shade(color, 0.78))         # belt
    d.rectangle([232, 326, 268, 356], outline="#8a6d2f", width=5)
    return img


def sweater(color):
    img, d = base_torso()
    body = [(150, 95), (88, 138), (58, 285), (128, 305), (138, 525),
            (362, 525), (372, 305), (442, 285), (412, 138), (350, 95),
            (308, 72), (250, 96), (192, 72)]
    d.polygon(body, fill=shade(color, 1.0))
    for x in range(150, 355, 18):                                      # knit ribs
        d.line([x, 120, x - 6, 520], fill=shade(color, 0.88), width=4)
    d.rectangle([192, 58, 308, 92], fill=shade(color, 0.85))           # collar
    d.line([138, 525, 362, 525], fill=shade(color, 0.78), width=8)
    return img


def dress(color, accent):
    img = Image.new("RGBA", (500, 760), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    bodice = [(170, 80), (140, 120), (150, 300), (350, 300), (360, 120),
              (330, 80), (300, 62), (250, 88), (200, 62)]
    d.polygon(bodice, fill=shade(color, 1.0))
    skirt = [(150, 300), (350, 300), (430, 700), (70, 700)]
    d.polygon(skirt, fill=shade(color, 0.94))
    for x in range(165, 340, 30):                                      # pleats
        d.line([x, 310, x - 28, 695], fill=shade(color, 0.8), width=5)
    d.rectangle([148, 292, 352, 316], fill=shade(accent, 1.0))         # sash
    d.arc([198, 48, 302, 122], 0, 180, fill=shade(color, 0.72), width=9)
    d.line([70, 700, 430, 700], fill=shade(color, 0.75), width=6)
    return img


GARMENTS = {
    "denim-jacket": jacket("#3d6391", "#7d99bd"),
    "floral-dress": dress("#c94f6d", "#f2c14e"),
    "camel-coat": coat("#b98d54"),
    "stripe-tee": tshirt("#e8e6df", "#2e4057"),
    "grey-hoodie": hoodie("#8d9299"),
    "black-blazer": jacket("#23232a", "#3a3a44"),
    "mustard-sweater": sweater("#d9a441"),
    "sage-dress": dress("#7d9b76", "#e8e3d3"),
}
for gid, im in GARMENTS.items():
    im.save(os.path.join(GDIR, gid + ".png"))
print("garments:", ", ".join(GARMENTS))

# ------------------------------------------------------------------- model
W, H = 600, 860
model = Image.new("RGB", (W, H), (240, 238, 233))
d = ImageDraw.Draw(model, "RGBA")
d.rectangle([0, 700, W, H], fill=(222, 218, 210))                      # floor
skin = (222, 184, 150)
d.ellipse([252, 42, 348, 138], fill=skin)                              # head
d.pieslice([244, 20, 356, 120], 180, 360, fill=(74, 56, 44))          # hair
d.rectangle([282, 128, 318, 168], fill=skin)                           # neck
# base outfit: plain grey tee + dark trousers (garments overlay the torso)
tee = [(215, 160), (165, 185), (140, 300), (200, 315), (208, 470),
       (392, 470), (400, 315), (460, 300), (435, 185), (385, 160),
       (345, 148), (300, 166), (255, 148)]
d.polygon(tee, fill=(168, 170, 175))
d.polygon([(208, 470), (392, 470), (398, 800), (318, 800), (306, 560),
           (294, 560), (282, 800), (202, 800)], fill=(52, 56, 66))    # trousers
d.ellipse([196, 792, 282, 822], fill=(40, 40, 46))                     # shoes
d.ellipse([318, 792, 404, 822], fill=(40, 40, 46))
model.save(os.path.join(OUT, "model.png"))
print("model saved")

# ------------------------------------------------- demo simulated results
# Torso garments: paste at (100,148); dresses drawn on 500x760 paste (100,148).
for gid, gim in GARMENTS.items():
    canvas = model.convert("RGBA")
    target_w = 400
    scale = target_w / gim.width
    g = gim.resize((target_w, int(gim.height * scale)))
    canvas.alpha_composite(g, (100, 148))
    canvas.convert("RGB").save(os.path.join(RDIR, gid + ".png"))
print("demo results saved")
