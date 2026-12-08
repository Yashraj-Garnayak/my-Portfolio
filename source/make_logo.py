"""Makes the miniature logo from the real hero sphere (public/frames/loop/d, 72 frames, 24 fps loop).
Run: python3 source/make_logo.py   Writes public/logo/ and public/icon.png, public/apple-icon.png."""
import os
from PIL import Image, ImageChops, ImageDraw

ROOT = os.path.join(os.path.dirname(__file__), '..')
SRC = os.path.join(ROOT, 'public/frames/loop/d')
OUT = os.path.join(ROOT, 'public/logo')
BOX = (550, 60, 1310, 820)  # square around the sphere, centre (930, 440)


def tile(path, size):
    """Crop, turn the black background into alpha (alpha = brightest channel, boosted), un-premultiply, shrink."""
    im = Image.open(path).convert('RGB').crop(BOX)
    px = im.load()
    out = Image.new('RGBA', im.size)
    po = out.load()
    for y in range(im.size[1]):
        for x in range(im.size[0]):
            r, g, b = px[x, y]
            al = min(255, int(max(0, max(r, g, b) - 14) * 1.9))  # -14 drops the render's near-black noise
            k = 255 / al if al else 0
            po[x, y] = (min(255, int(r * k)), min(255, int(g * k)), min(255, int(b * k)), al)
    mask = Image.new('L', im.size, 0)  # round mask: the sphere is round, anything outside is background
    ImageDraw.Draw(mask).ellipse((8, 8, im.size[0] - 8, im.size[1] - 8), fill=255)
    out.putalpha(ImageChops.multiply(out.getchannel('A'), mask))
    return out.resize((size, size), Image.LANCZOS)


def save_anim(frames, name, duration):
    p = os.path.join(OUT, name)
    frames[0].save(p, save_all=True, append_images=frames[1:], duration=duration, loop=0,
                   lossless=False, quality=70, method=6)
    print(name, len(frames), 'frames', os.path.getsize(p) // 1024, 'KB')


os.makedirs(OUT, exist_ok=True)
names = sorted(os.listdir(SRC))
frames = [tile(os.path.join(SRC, n), 72) for n in names]
save_anim(frames[::2], 'sphere.webp', 84)  # 36 frames keep the 3 s loop
save_anim(frames[::6], 'sphere-fast.webp', 84)  # every 6th frame at the same duration = 3x speed
frames[0].save(os.path.join(OUT, 'sphere-still.webp'), quality=85)
frames[0].resize((64, 64), Image.LANCZOS).save(os.path.join(ROOT, 'public/icon.png'))
tile(os.path.join(SRC, names[0]), 180).save(os.path.join(ROOT, 'public/apple-icon.png'))
