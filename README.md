# Sklep z akcesoriami — SAGA Mercedes-Benz

Statyczny sklep-katalog z oryginalnymi akcesoriami Mercedes-Benz dla SAGA-ICS Sp. z o.o.
Działa bez backendu i bez bazy danych: wystarczy wgrać pliki na dowolny hosting.

## Jak działa

- **Katalog**: `data/products.js` (generowany z `data/products.json`), zdjęcia w `assets/products/`.
- **Zamówienia**: model „zapytanie → oferta”.
  - „Zapytaj o ten produkt” otwiera formularz na rcm-saga.pl (`?dzial=czesci-akcesoria`), z tematem wypełnionym nazwą i numerem katalogowym.
  - „Lista zapytania” (działa jak koszyk) pozwala zebrać kilka produktów i wysłać je mailem na `info@rcm-saga.mercedes-benz.pl` albo przez formularz kontaktowy.
- **Wygląd**: tokeny, fonty (MB Corpo) i logo z rcm-saga.pl.
- **Routing**: przez `#/...`, więc żadna konfiguracja serwera nie jest potrzebna.

## Wdrożenie (dowolny hosting statyczny)

1. Wgraj **całą zawartość** katalogu (bez `tools/`) do katalogu głównego subdomeny, np. `sklep.rcm-saga.pl`.
2. Ustaw DNS: rekord `A` lub `CNAME` subdomeny wskazujący na hosting.
3. Włącz SSL (Let's Encrypt).
4. Na rcm-saga.pl podmień link „Sklep internetowy ↗” na nowy adres. To robi firma od strony WWW.

Opcje: hosting firmowy (FTP), GitHub Pages, Netlify (przeciągnij folder na app.netlify.com/drop) albo Cloudflare Pages.

## Aktualizacja katalogu

```
python tools/import_catalog.py --limit 24   # pobiera produkty i zdjęcia
python tools/build_data.py                  # generuje data/products.js
```

## Podgląd lokalny

```
python -m http.server 8080
```
Potem otwórz http://localhost:8080
