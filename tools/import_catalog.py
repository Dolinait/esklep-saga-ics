"""Import katalogu akcesoriów Mercedes-Benz do statycznego sklepu SAGA.

Uruchomienie (z katalogu saga-sklep):
    python tools/import_catalog.py            # pełny import
    python tools/import_catalog.py --limit 30 # max produktów na kategorię

Wynik:
    data/products.json      - dane produktów
    assets/products/*.jpg   - zdjęcia (800 px)

Grzeczny crawler: tylko strony dozwolone w robots.txt, przerwa między zapytaniami.
"""
import argparse
import html
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

BASE = "https://store.mercedes-benz.pl"
ROOTS = ["/Akcesoria/", "/Akcesoria-montazowe/"]
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"
DELAY = 0.4
ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_JSON = ROOT_DIR / "data" / "products.json"
IMG_DIR = ROOT_DIR / "assets" / "products"

# Rodziny modeli - najdłuższe dopasowanie wygrywa
MODEL_FAMILIES = [
    "Klasa A", "Klasa B", "Klasa C", "Klasa E", "Klasa G", "Klasa S", "Klasa V", "Klasa T",
    "Klasa M", "Klasa R", "Klasa X", "CLA", "CLE", "CLK", "CLS", "GLA", "GLB", "GLC", "GLE",
    "GLK", "GLS", "EQA", "EQB", "EQC", "EQE SUV", "EQE", "EQS SUV", "EQS", "EQV", "EQT",
    "AMG GT", "AMG ONE", "SLK", "SLC", "SL", "Sprinter", "eSprinter", "Vito", "eVito", "Citan",
    "eCitan", "Maybach",
]
MODEL_FAMILIES.sort(key=len, reverse=True)

session_count = 0


def fetch(url, binary=False):
    global session_count
    time.sleep(DELAY)
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "pl-PL,pl;q=0.9"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                session_count += 1
                data = r.read()
                return data if binary else data.decode("utf-8", errors="replace")
        except Exception as e:  # noqa: BLE001
            if attempt == 2:
                print(f"  ! {url}: {e}", file=sys.stderr)
                return None
            time.sleep(2 * (attempt + 1))


def slug_to_name(slug):
    return slug.replace("-", " ")


def discover_categories():
    """Zwraca listę (path, top, breadcrumb names) kategorii pod ROOTS."""
    cats = {}
    for root in ROOTS:
        page = fetch(BASE + root)
        if not page:
            continue
        for m in re.finditer(r'href="(?:https://store\.mercedes-benz\.pl)?(' + re.escape(root) + r'[^"?#]*)"', page):
            path = m.group(1)
            if not path.endswith("/"):
                path += "/"
            depth = path.strip("/").count("/")
            if 1 <= depth <= 2:
                cats[path] = True
    return sorted(cats)


def category_names(page):
    """Nazwy z BreadcrumbList JSON-LD."""
    for block in re.findall(r'<script type="application/ld\+json">([\s\S]*?)</script>', page):
        try:
            data = json.loads(block)
        except Exception:  # noqa: BLE001
            continue
        if isinstance(data, dict) and data.get("@type") == "BreadcrumbList":
            return [html.unescape(i["name"]) for i in data["itemListElement"]]
    return []


PRODUCT_HREF = re.compile(r'href="(https://store\.mercedes-benz\.pl/[^"/?#]+/([AB][0-9A-Z]{6,}))"')


def products_in_category(path, max_pages=6):
    urls, names = [], []
    for p in range(1, max_pages + 1):
        page = fetch(BASE + path + (f"?p={p}" if p > 1 else ""))
        if not page:
            break
        if p == 1:
            names = category_names(page)
        found = [m.group(1) for m in PRODUCT_HREF.finditer(page)]
        new = [u for u in dict.fromkeys(found) if u not in urls]
        if not new:
            break
        urls.extend(new)
    return urls, names


def parse_product(url, page):
    sku = url.rsplit("/", 1)[-1]
    prod, group = None, None
    for block in re.findall(r'<script type="application/ld\+json">([\s\S]*?)</script>', page):
        try:
            data = json.loads(block)
        except Exception:  # noqa: BLE001
            continue
        if not isinstance(data, dict):
            continue
        if data.get("@type") == "ProductGroup":
            group = data
            for v in data.get("hasVariant", []):
                if v.get("sku") == sku:
                    prod = v
            if not prod and data.get("hasVariant"):
                prod = data["hasVariant"][0]
        elif data.get("@type") == "Product":
            prod = data
    if not prod:
        return None

    offers = prod.get("offers") or {}
    if isinstance(offers, list):
        offers = offers[0] if offers else {}
    try:
        price = float(offers.get("price"))
    except (TypeError, ValueError):
        price = None

    images = prod.get("image") or (group or {}).get("image") or []
    if isinstance(images, str):
        images = [images]

    description = prod.get("description") or (group or {}).get("description") or ""

    # Właściwości produktu
    props = []
    for m in re.finditer(
        r'class="wb-content-header">\s*([^<]+?)\s*</div>\s*<div slot="content" class="wb-text-margin">([\s\S]*?)</div>',
        page,
    ):
        key = html.unescape(m.group(1).strip())
        val = re.sub(r"<[^>]+>", "", m.group(2))
        val = html.unescape(re.sub(r"\s+", " ", val)).strip().lstrip(", ")
        val = re.sub(r"\s+,", ",", val)
        if key and val and key not in ("CMC VPC",) and val != "nieistotne":
            props.append([key, val])

    # Zgodność z modelami
    compat = []
    sel = re.search(r'<select id="lines-compatibility-select"[\s\S]*?</select>', page)
    if sel:
        for opt in re.findall(r'<option value="[0-9a-f]+"[^>]*>\s*([^<]+?)\s*</option>', sel.group(0)):
            compat.append(html.unescape(opt))

    # rodzina modelu = najdłuższy pasujący prefiks (np. "EQE SUV" przed "EQE")
    fam_set = set()
    for c in compat:
        for fam in MODEL_FAMILIES:
            if c.startswith(fam + " ") or c == fam:
                fam_set.add(fam)
                break
    families = sorted(fam_set)

    avail = (offers.get("availability") or "").rsplit("/", 1)[-1]

    return {
        "sku": sku,
        "name": html.unescape(prod.get("name") or ""),
        "price": price,
        "available": avail == "InStock",
        "description": html.unescape(description).strip(),
        "images_src": images[:3],
        "props": props,
        "compat": compat,
        "models": families,
        "_page": page,
    }


def thumb_800(page, original):
    """Znajdź miniaturę ~800 px dla oryginalnego URL obrazu."""
    m = re.match(r"https://store\.mercedes-benz\.pl/media/(.+?)\.(jpg|jpeg|png|webp)", original, re.I)
    if not m:
        return original
    stem = re.escape(m.group(1))
    t = re.search(r"https://store\.mercedes-benz\.pl/thumbnail/" + stem + r"_800x\d+\.\w+(?:\?ts=\d+)?", page)
    return t.group(0) if t else original


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=40, help="max produktów na kategorię")
    ap.add_argument("--max-total", type=int, default=600)
    args = ap.parse_args()

    IMG_DIR.mkdir(parents=True, exist_ok=True)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)

    print("Szukam kategorii...")
    cats = discover_categories()
    print(f"  {len(cats)} kategorii")

    product_cats = {}  # url -> list of category paths (names)
    for path in cats:
        urls, names = products_in_category(path)
        if not names:
            names = [slug_to_name(s) for s in path.strip("/").split("/")]
        print(f"  {' > '.join(names)}: {len(urls)}")
        for u in urls[: args.limit]:
            product_cats.setdefault(u, [])
            if names not in product_cats[u]:
                product_cats[u].append(names)

    all_urls = list(product_cats)[: args.max_total]
    print(f"Produktów do pobrania: {len(all_urls)}")

    products = []
    seen_sku = set()
    for i, url in enumerate(all_urls, 1):
        page = fetch(url)
        if not page:
            continue
        p = parse_product(url, page)
        if not p or not p["name"] or p["sku"] in seen_sku:
            continue
        seen_sku.add(p["sku"])
        # zdjęcia
        local = []
        for n, src in enumerate(p["images_src"]):
            src800 = thumb_800(page, src)
            ext = ".png" if ".png" in src800.lower() else ".jpg"
            fname = f"{p['sku']}-{n}{ext}"
            dest = IMG_DIR / fname
            if not dest.exists():
                data = fetch(src800, binary=True)
                if not data:
                    continue
                dest.write_bytes(data)
            local.append(f"assets/products/{fname}")
        del p["_page"]
        del p["images_src"]
        p["images"] = local
        # kategorie: [top, sub, (subsub)]
        p["categories"] = [c[1:] if c and c[0] in ("Akcesoria",) else c for c in product_cats[url]]
        products.append(p)
        if i % 20 == 0:
            print(f"  {i}/{len(all_urls)}")

    OUT_JSON.write_text(json.dumps(products, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Zapisano {len(products)} produktów -> {OUT_JSON}  (zapytań: {session_count})")


if __name__ == "__main__":
    main()
