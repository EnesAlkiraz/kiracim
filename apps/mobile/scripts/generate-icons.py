"""Rasterize the Kiracım geometric house/key mark into required PNG sizes."""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
NAVY = (11, 18, 32, 255)
TEAL = (45, 212, 191, 255)
SCALE = 4


def draw_round_line(
    draw: ImageDraw.ImageDraw,
    start: tuple[float, float],
    end: tuple[float, float],
    width: int,
) -> None:
    draw.line([start, end], fill=TEAL, width=width)
    radius = width / 2
    for x, y in (start, end):
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=TEAL)


def draw_mark(draw: ImageDraw.ImageDraw, size: int, inset: float) -> None:
    s = size / 512.0
    stroke = max(3, int(24 * s * (1.0 - inset * 0.12)))
    key_stroke = max(2, int(20 * s * (1.0 - inset * 0.12)))

    def p(x: float, y: float) -> tuple[float, float]:
        cx = 256.0
        cy = 256.0
        return ((cx + (x - cx) * (1.0 - inset)) * s, (cy + (y - cy) * (1.0 - inset)) * s)

    roof = [p(108, 248), p(232, 132), p(356, 248)]
    draw_round_line(draw, roof[0], roof[1], stroke)
    draw_round_line(draw, roof[1], roof[2], stroke)
    walls = [p(140, 248), p(140, 378), p(324, 378), p(324, 248)]
    draw_round_line(draw, walls[0], walls[1], stroke)
    draw_round_line(draw, walls[1], walls[2], stroke)
    draw_round_line(draw, walls[2], walls[3], stroke)
    door = [p(206, 378), p(206, 308), p(258, 308), p(258, 378)]
    draw_round_line(draw, door[0], door[1], stroke)
    draw_round_line(draw, door[1], door[2], stroke)
    draw_round_line(draw, door[2], door[3], stroke)

    cx, cy = p(338, 338)
    r = 28 * s * (1.0 - inset)
    draw.ellipse((cx - r, cy - r, cx + r, cy + r), outline=TEAL, width=key_stroke)
    draw_round_line(draw, p(358, 358), p(412, 412), key_stroke)
    draw_round_line(draw, p(392, 392), p(418, 392), key_stroke)
    draw_round_line(draw, p(404, 404), p(404, 430), key_stroke)


def render(size: int, *, rounded: bool, inset: float) -> Image.Image:
    canvas = size * SCALE
    image = Image.new("RGBA", (canvas, canvas), NAVY)
    draw = ImageDraw.Draw(image)
    if rounded:
        radius = int(112 * canvas / 512)
        draw.rounded_rectangle((0, 0, canvas - 1, canvas - 1), radius=radius, fill=NAVY)
    draw_mark(draw, canvas, inset)
    return image.resize((size, size), Image.Resampling.LANCZOS)


def save(image: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, format="PNG")
    print(f"wrote {path.relative_to(ROOT)} {image.size}")


def main() -> None:
    icon = render(1024, rounded=True, inset=0.02)
    adaptive = render(1024, rounded=False, inset=0.18)
    splash = render(200, rounded=True, inset=0.04)
    favicon = render(48, rounded=True, inset=0.0)
    apple = render(180, rounded=True, inset=0.02)
    icon_192 = render(192, rounded=True, inset=0.02)
    icon_512 = render(512, rounded=True, inset=0.02)

    save(icon, ROOT / "assets" / "icon.png")
    save(adaptive, ROOT / "assets" / "adaptive-icon.png")
    save(splash, ROOT / "assets" / "splash-icon.png")
    save(favicon, ROOT / "assets" / "favicon.png")
    save(apple, ROOT / "assets" / "apple-touch-icon.png")
    save(apple, ROOT / "public" / "apple-touch-icon.png")
    save(icon_192, ROOT / "public" / "assets" / "icon-192.png")
    save(icon_512, ROOT / "public" / "assets" / "icon-512.png")
    save(icon_512, ROOT / "public" / "assets" / "icon.png")
    save(favicon, ROOT / "public" / "favicon.png")


if __name__ == "__main__":
    main()
