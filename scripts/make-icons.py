"""Builds every app icon and the in-app logo from branding/logo-source.webp.

The source is black line art on white. It is turned into an alpha mask
(black = solid, white = clear), then colored for each use.
Run with: npm run icons   (needs Python 3 with Pillow: pip install pillow)
"""
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "branding" / "logo-source.webp"
OUT = ROOT / "public"

BG = (0x0B, 0x09, 0x07)
STOPS = [(0.0, (0xFF, 0xC9, 0x3C)), (0.55, (0xFF, 0x8A, 0x1E)), (1.0, (0xF2, 0x50, 0x1D))]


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


def flame(size: tuple[int, int]) -> Image.Image:
    """Diagonal amber > orange > ember gradient, matching the app's --flame."""
    w, h = size
    small = Image.new("RGB", (64, 64))
    px = small.load()
    for y in range(64):
        for x in range(64):
            t = min(1.0, max(0.0, (x + y) / 126))
            for (t0, c0), (t1, c1) in zip(STOPS, STOPS[1:]):
                if t <= t1:
                    k = (t - t0) / (t1 - t0)
                    px[x, y] = tuple(round(a + (b - a) * k) for a, b in zip(c0, c1))
                    break
    return small.resize((w, h), Image.BICUBIC)


def fit(mask: Image.Image, box: int) -> Image.Image:
    m = mask.copy()
    m.thumbnail((box, box), Image.LANCZOS)
    return m


def flame_logo(width: int) -> Image.Image:
    """Flame-colored dragon on transparent, for use on dark backgrounds."""
    m = fit(logo_mask(), width)
    art = flame(m.size).convert("RGBA")
    art.putalpha(m)
    return art


def icon(size: int, art_ratio: float, rounded: bool = False) -> Image.Image:
    """Dark square with the flame dragon centred and a soft ember glow behind it."""
    img = Image.new("RGBA", (size, size), BG + (255,))
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    r = size * 0.42
    ImageDraw.Draw(glow).ellipse(
        [size / 2 - r, size / 2 - r * 0.9, size / 2 + r, size / 2 + r * 1.0], fill=(242, 80, 29, 70)
    )
    img.alpha_composite(glow.filter(ImageFilter.GaussianBlur(size * 0.09)))
    art = flame_logo(round(size * art_ratio))
    img.alpha_composite(art, ((size - art.width) // 2, (size - art.height) // 2))
    if rounded:
        corner = Image.new("L", (size, size), 0)
        ImageDraw.Draw(corner).rounded_rectangle([0, 0, size - 1, size - 1], radius=round(size * 0.22), fill=255)
        img.putalpha(ImageChops.multiply(img.getchannel("A"), corner))
    return img


def main() -> None:
    icons = OUT / "icons"
    icons.mkdir(parents=True, exist_ok=True)
    icon(192, 0.80).save(icons / "icon-192.png", optimize=True)
    icon(512, 0.80).save(icons / "icon-512.png", optimize=True)
    # Maskable icons get cropped to a circle by Android: keep the art inside the safe zone.
    icon(512, 0.62).save(icons / "icon-maskable-512.png", optimize=True)
    icon(180, 0.80).save(icons / "apple-touch-icon.png", optimize=True)
    icon(64, 0.88, rounded=True).save(icons / "favicon-64.png", optimize=True)
    flame_logo(480).save(OUT / "logo.png", optimize=True)
    print("icons and logo written")


if __name__ == "__main__":
    main()
