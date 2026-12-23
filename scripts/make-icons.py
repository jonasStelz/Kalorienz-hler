"""Draws the app icons: a slice of bread whose crumb pattern is a barcode. Needs Pillow."""
from PIL import Image, ImageDraw

S = 2048
PLUM, LIME, INK = "#4a1f4f", "#d9e021", "#4a1f4f"

def draw(scale: float) -> Image.Image:
    img = Image.new("RGB", (S, S), PLUM)
    d = ImageDraw.Draw(img)
    def box(x0, y0, x1, y1):
        return [S / 2 + (v - 0.5) * S * scale for v in (x0, y0, x1, y1)]
    d.ellipse(box(0.10, 0.12, 0.56, 0.54), fill=LIME)
    d.ellipse(box(0.44, 0.12, 0.90, 0.54), fill=LIME)
    d.rounded_rectangle(box(0.17, 0.26, 0.83, 0.88), radius=0.07 * S * scale, fill=LIME)
    x = 0.27
    for width in (0.05, 0.025, 0.07, 0.025, 0.05, 0.03):
        d.rectangle(box(x, 0.36, x + width, 0.76), fill=INK)
        x += width + 0.042
    return img

for name, size, scale in (("icon-192", 192, 0.86), ("icon-512", 512, 0.86), ("apple-touch-icon", 180, 0.86), ("icon-maskable-512", 512, 0.66)):
    draw(scale).resize((size, size), Image.LANCZOS).save(f"public/icons/{name}.png")
