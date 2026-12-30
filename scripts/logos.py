"""Redraws src/logos.webp from the list in src/brands.ts. Run it after changing the list: python3 scripts/logos.py
Only the website names in the list are sent out, to Google's public icon service. Needs Pillow."""
import io, pathlib, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

ROOT, SIZE, COLS = pathlib.Path(__file__).parent.parent, 96, 16
SITES = [l.split('|')[0] for l in re.search(r'LIST = `\n(.*?)`', (ROOT / 'src/brands.ts').read_text(), re.S)[1].split('\n')]
URL = 'https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://'

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=15) as r:
        return Image.open(io.BytesIO(r.read(2_000_000))).convert('RGBA')

def logo(site):
    best = None
    for url in (URL + 'www.' + site, URL + site):
        try: im = get(url)
        except Exception: continue
        if not best or im.width > best.width: best = im
        if best.width >= 96: break
    return best

if __name__ == '__main__':
    with ThreadPoolExecutor(12) as pool: found = list(pool.map(logo, SITES))
    sheet = Image.new('RGBA', (COLS * SIZE, -(-len(SITES) // COLS) * SIZE), 'white')
    for i, (site, im) in enumerate(zip(SITES, found)):
        if not im or im.width < 32: print(site, 'missing' if not im else f'only {im.width}px')
        if not im: continue
        # Artwork that reaches the corners fills its tile; anything else gets a little white space.
        full = all(im.getpixel(p)[3] > 200 for p in ((0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1)))
        n = SIZE if full else SIZE - 16
        im = im.resize((n, n), Image.LANCZOS)
        sheet.alpha_composite(im, (i % COLS * SIZE + (SIZE - n) // 2, i // COLS * SIZE + (SIZE - n) // 2))
    sheet.convert('RGB').save(ROOT / 'src/logos.webp', quality=82, method=6)
    print(len(SITES), 'logos', (ROOT / 'src/logos.webp').stat().st_size, 'bytes')
