"""Draws the app icons: an energy ring around a leaf. Needs Pillow."""
from PIL import Image, ImageChops, ImageDraw

S = 2048
TOP, BOTTOM, RING, TRACK, LEAF = (18, 122, 74), (9, 70, 46), "#b9f06a", "#2f8a5c", "#ffffff"

def draw(scale: float) -> Image.Image:
    img = Image.new("RGB", (1, S))
    for y in range(S):
        img.putpixel((0, y), tuple(round(a + (b - a) * y / S) for a, b in zip(TOP, BOTTOM)))
    img = img.resize((S, S))
    d = ImageDraw.Draw(img)
    def at(v: float) -> float:
        return S / 2 + v * S * scale
    r, w = 0.38, 0.085
    d.arc([at(-r), at(-r), at(r), at(r)], 0, 360, fill=TRACK, width=round(w * S * scale))
    d.arc([at(-r), at(-r), at(r), at(r)], -90, 170, fill=RING, width=round(w * S * scale))
    # Round ends of the ring.
    from math import cos, radians, sin
    for angle in (-90, 170):
        x, y = (r - w / 2) * cos(radians(angle)), (r - w / 2) * sin(radians(angle))
        d.ellipse([at(x - w / 2), at(y - w / 2), at(x + w / 2), at(y + w / 2)], fill=RING)
    # The leaf is where two circles overlap, turned to the right.
    a, b = Image.new("L", (S, S)), Image.new("L", (S, S))
    ImageDraw.Draw(a).ellipse([at(-0.30), at(-0.21), at(0.12), at(0.21)], fill=255)
    ImageDraw.Draw(b).ellipse([at(-0.12), at(-0.21), at(0.30), at(0.21)], fill=255)
    leaf = ImageChops.multiply(a, b)
    ImageDraw.Draw(leaf).line([at(0), at(-0.07), at(0), at(0.25)], fill=0, width=round(0.022 * S * scale))
    leaf = leaf.rotate(-38, resample=Image.BICUBIC)
    img.paste(LEAF, (0, 0), leaf)
    return img

for name, size, scale in (("icon-192", 192, 1), ("icon-512", 512, 1), ("apple-touch-icon", 180, 1), ("icon-maskable-512", 512, 0.78)):
    draw(scale).resize((size, size), Image.LANCZOS).save(f"public/icons/{name}.png")
