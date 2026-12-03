"""Builds every app icon and the in-app logo from branding/logo-source.webp.

The source is black line art (ink stored as opacity). It is turned into an alpha
mask, then drawn in sumi ink: solid for the logo and icons, faint for the page watermark.
Run with: npm run icons   (needs Python 3 with Pillow: pip install pillow)
"""
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "branding" / "logo-source.webp"
OUT = ROOT / "public"

PAPER = (0xEF, 0xE7, 0xD8)  # sand paper, matches --paper
INK = (0x1B, 0x18, 0x15)  # sumi ink, matches --ink


def logo_mask() -> Image.Image:
    """Alpha mask of the artwork, cropped tight to its edges."""
    src = Image.open(SRC)
    if "A" in src.getbands():
        # Ink stored as opacity (black on transparent). Drop faint edge noise.
        mask = src.getchannel("A").point(lambda v: 0 if v < 8 else v)
    else:
        # Ink on white paper: dark = solid, white = clear.
        gray = src.convert("L")
        mask = gray.point(lambda v: 0 if v > 225 else 255 if v < 60 else int((225 - v) * 255 / 165))
    return mask.crop(mask.getbbox())


def fit(mask: Image.Image, box: int) -> Image.Image:
    m = mask.copy()
    m.thumbnail((box, box), Image.LANCZOS)
    return m


def ink_logo(width: int, opacity: float = 1.0) -> Image.Image:
    """Dragon in sumi ink on transparent. Lower opacity gives a faint ink-wash watermark."""
    m = fit(logo_mask(), width)
    if opacity < 1:
        m = m.point(lambda v: round(v * opacity))
    art = Image.new("RGBA", m.size, INK + (255,))
    art.putalpha(m)
    return art


def icon(size: int, art_ratio: float, rounded: bool = False) -> Image.Image:
    """Smooth sand paper with the ink dragon centred."""
    img = Image.new("RGBA", (size, size), PAPER + (255,))
    art = ink_logo(round(size * art_ratio))
    img.alpha_composite(art, ((size - art.width) // 2, (size - art.height) // 2))
    if rounded:
        corner = Image.new("L", (size, size), 0)
        ImageDraw.Draw(corner).rounded_rectangle([0, 0, size - 1, size - 1], radius=round(size * 0.22), fill=255)
        img.putalpha(ImageChops.multiply(img.getchannel("A"), corner))
    return img


def main() -> None:
    icons = OUT / "icons"
    icons.mkdir(parents=True, exist_ok=True)
    icon(192, 0.78).save(icons / "icon-192.png", optimize=True)
    icon(512, 0.78).save(icons / "icon-512.png", optimize=True)
    # Maskable icons get cropped to a circle by Android: keep the art inside the safe zone.
    icon(512, 0.62).save(icons / "icon-maskable-512.png", optimize=True)
    icon(180, 0.78).save(icons / "apple-touch-icon.png", optimize=True)
    icon(64, 0.88, rounded=True).save(icons / "favicon-64.png", optimize=True)
    ink_logo(480).save(OUT / "logo.png", optimize=True)
    ink_logo(680, opacity=0.045).save(OUT / "watermark.png", optimize=True)
    print("icons, logo and watermark written")


if __name__ == "__main__":
    main()
