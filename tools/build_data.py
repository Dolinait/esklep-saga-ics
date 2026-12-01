"""Konwertuje data/products.json -> data/products.js (strona działa też z file:// bez serwera)."""
import json
from pathlib import Path

root = Path(__file__).resolve().parent.parent
data = json.loads((root / "data" / "products.json").read_text(encoding="utf-8"))
# odrzuć uszkodzone zdjęcia (<2 KB) i produkty bez zdjęć
for p in data:
    p["images"] = [i for i in p.get("images", []) if (root / i).exists() and (root / i).stat().st_size > 2000]
data = [p for p in data if p.get("name") and p.get("images")]
js = "window.PRODUCTS=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n"
(root / "data" / "products.js").write_text(js, encoding="utf-8")
print(f"data/products.js: {len(data)} produktów, {len(js) // 1024} KB")
