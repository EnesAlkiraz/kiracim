"""Build Kiracım launcher/PWA icons from the master artwork."""

from __future__ import annotations

from collections import deque
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
MASTER_CANDIDATES = [
    ROOT / "assets" / "icon-master.png",
    ROOT / "assets" / "icon-master.jpg",
]
NAVY = (11, 18, 32, 255)
NAVY_RGB = (11, 18, 32)


def is_near_white(pixel: tuple[int, ...]) -> bool:
    return pixel[0] >= 242 and pixel[1] >= 242 and pixel[2] >= 242


def fill_outer_white(image: Image.Image) -> Image.Image:
    rgb = image.convert("RGB")
    width, height = rgb.size
    pixels = rgb.load()
    seen = [[False] * width for _ in range(height)]
    queue: deque[tuple[int, int]] = deque()

    def enqueue(x: int, y: int) -> None:
        if x < 0 or y < 0 or x >= width or y >= height or seen[y][x]:
            return
        if not is_near_white(pixels[x, y]):
            return
        seen[y][x] = True
        queue.append((x, y))

    for x in range(width):
        enqueue(x, 0)
        enqueue(x, height - 1)
    for y in range(height):
        enqueue(0, y)
        enqueue(width - 1, y)

    while queue:
        x, y = queue.popleft()
        pixels[x, y] = NAVY_RGB
        enqueue(x + 1, y)
        enqueue(x - 1, y)
        enqueue(x, y + 1)
        enqueue(x, y - 1)

    return rgb.convert("RGBA")


def load_master() -> Image.Image:
    for candidate in MASTER_CANDIDATES:
        if candidate.exists():
            filled = fill_outer_white(Image.open(candidate))
            return filled.resize((1024, 1024), Image.Resampling.LANCZOS)
    raise FileNotFoundError("assets/icon-master.png or assets/icon-master.jpg is required")


def rounded(image: Image.Image, radius_ratio: float = 0.22) -> Image.Image:
    size = image.size[0]
    mask = Image.new("L", image.size, 0)
    draw = ImageDraw.Draw(mask)
    radius = int(size * radius_ratio)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    out = Image.new("RGBA", image.size, (0, 0, 0, 0))
    out.paste(image, mask=mask)
    return out


def resize(image: Image.Image, size: int) -> Image.Image:
    return image.resize((size, size), Image.Resampling.LANCZOS)


def adaptive_foreground(master: Image.Image) -> Image.Image:
    canvas = Image.new("RGBA", (1024, 1024), NAVY)
    inset = 168
    inner = master.resize((1024 - inset * 2, 1024 - inset * 2), Image.Resampling.LANCZOS)
    canvas.paste(inner, (inset, inset))
    return canvas


def save(image: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, format="PNG")
    print(f"wrote {path.relative_to(ROOT)} {image.size}")


def main() -> None:
    master = load_master()
    save(master, ROOT / "assets" / "icon-master.png")

    icon = master
    adaptive = adaptive_foreground(master)
    splash = rounded(resize(master, 200), 0.22)
    favicon = resize(master, 48)
    apple = resize(master, 180)
    icon_192 = resize(master, 192)
    icon_512 = resize(master, 512)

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
