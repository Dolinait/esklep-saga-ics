/* SAGA Mercedes-Benz — sklep z akcesoriami (statyczny, bez backendu) */
(function () {
  "use strict";

  // ---------- Konfiguracja ----------
  const CONTACT_URL = "https://rcm-saga.pl/kontakt/";
  const CONTACT_DEPT = "czesci-akcesoria";
  const INQ_EMAIL = "info@rcm-saga.mercedes-benz.pl";
  const PHONE = "+48 32 888 20 00";
  const PHONE_HREF = "tel:+48328882000";
  const PAGE_SIZE = 24;

  const CATS = [
    { slug: "wnetrze", name: "Wnętrze", lead: "Komfort, porządek i ochrona wnętrza — dopasowane do Twojego Mercedesa." },
    { slug: "dywaniki", name: "Dywaniki", lead: "Oryginalne dywaniki welurowe, rypsowe i całoroczne, projektowane na podstawie danych CAD pojazdu." },
    { slug: "kola", name: "Koła i felgi", lead: "Obręcze z lekkiego stopu, koła AMG, łańcuchy śniegowe i akcesoria." },
    { slug: "nadwozie", name: "Nadwozie", lead: "Spojlery, haki holownicze, elementy ozdobne i ochrona nadwozia." },
    { slug: "transport", name: "Transport", lead: "Bagażniki dachowe, boksy i bagażniki rowerowe Mercedes-Benz." },
    { slug: "amg", name: "AMG", lead: "Akcesoria AMG — sportowy charakter w każdym detalu." },
    { slug: "ladowanie", name: "Ładowanie", lead: "Przewody i systemy ładowania dla pojazdów elektrycznych i hybrydowych." },
    { slug: "multimedia", name: "Multimedia", lead: "Aktualizacje nawigacji, kamery, wideorejestratory i rozrywka." },
  ];
  const CAT_BY_SLUG = Object.fromEntries(CATS.map((c) => [c.slug, c]));

  const TOP_MAP = {
    "Wnętrze": "wnetrze",
    "Dywaniki podłogowe": "dywaniki",
    "Koła": "kola",
    "Nadwozie": "nadwozie",
    "Spojlery": "nadwozie",
    "Systemy bagażników": "transport",
    "AMG": "amg",
    "Ładowanie": "ladowanie",
    "Kamery": "multimedia",
    "Nawigacja": "multimedia",
  };

  // ---------- Dane ----------
  const RAW = Array.isArray(window.PRODUCTS) ? window.PRODUCTS : [];
  const slugify = (s) =>
    s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  const PRODUCTS = RAW.map((p, i) => {
    const cats = new Set();
    const subs = {}; // catSlug -> Set(subName)
    (p.categories || []).forEach((path) => {
      let pp = path.slice();
      if (pp[0] === "Akcesoria montażowe") pp = pp.slice(1);
      const top = pp[0];
      const slug = TOP_MAP[top];
      if (!slug) return;
      cats.add(slug);
      let sub = pp.length > 1 ? pp[pp.length - 1] : null;
      if (top === "Spojlery" && !sub) sub = "Spojlery";
      if (top === "Kamery" || top === "Nawigacja") sub = sub || top;
      if (sub) (subs[slug] = subs[slug] || new Set()).add(sub);
    });
    // Dywaniki pod "Wnętrze" też są dywanikami
    if (subs.wnetrze && subs.wnetrze.has("Dywaniki podłogowe")) cats.add("dywaniki");
    return Object.assign({}, p, {
      idx: i,
      cats: [...cats],
      subs: Object.fromEntries(Object.entries(subs).map(([k, v]) => [k, [...v]])),
      models: p.models || [],
      hay: (p.name + " " + p.sku + " " + (p.models || []).join(" ")).toLowerCase(),
    });
  });
  const BY_SKU = Object.fromEntries(PRODUCTS.map((p) => [p.sku, p]));

  const MODEL_COUNTS = {};
  PRODUCTS.forEach((p) => p.models.forEach((m) => (MODEL_COUNTS[m] = (MODEL_COUNTS[m] || 0) + 1)));
  const MODEL_ORDER = ["Klasa A", "Klasa B", "Klasa C", "Klasa E", "Klasa S", "CLA", "CLE", "CLS", "GLA", "GLB", "GLC", "GLE", "GLS", "Klasa G", "SL", "AMG GT", "EQA", "EQB", "EQE", "EQE SUV", "EQS", "EQS SUV", "Klasa V", "Klasa T", "Citan", "Vito", "Sprinter"];
  const MODELS = Object.keys(MODEL_COUNTS)
    .filter((m) => MODEL_COUNTS[m] >= 3)
    .sort((a, b) => {
      const ia = MODEL_ORDER.indexOf(a), ib = MODEL_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, "pl");
    });

  // ---------- Pomocnicze ----------
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "PLN" });
  const priceHtml = (p, big) =>
    p.price != null
      ? `<span class="price">${fmt.format(p.price)}${big ? "" : "<small>brutto</small>"}</span>`
      : `<span class="price ask">Cena na zapytanie</span>`;
  const img = (p, n = 0) => (p.images && p.images[n]) || "assets/img/placeholder.svg";
  const fmtSku = (s) => s;

  function contactLink(subject) {
    const u = new URL(CONTACT_URL);
    u.searchParams.set("dzial", CONTACT_DEPT);
    u.searchParams.set("temat", subject.slice(0, 180));
    return u.toString() + "#formularz-kontaktowy";
  }

  const ICON_PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>';
  const ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12l5 5 9-10"/></svg>';

  // ---------- Lista zapytania (localStorage, z zabezpieczeniem) ----------
  const STORE_KEY = "saga-inquiry-v1";
  let inquiry = {};
  try { inquiry = JSON.parse(localStorage.getItem(STORE_KEY) || "{}") || {}; } catch (e) { inquiry = {}; }
  Object.keys(inquiry).forEach((k) => { if (!BY_SKU[k]) delete inquiry[k]; });
  function saveInquiry() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(inquiry)); } catch (e) { /* brak pamięci — działa w sesji */ }
    const n = Object.values(inquiry).reduce((a, b) => a + b, 0);
    const b = $("#inqCount");
    b.textContent = n; b.dataset.n = n;
  }
  function toggleInquiry(sku) {
    if (inquiry[sku]) { delete inquiry[sku]; toast("Usunięto z listy zapytania"); }
    else { inquiry[sku] = 1; toast('Dodano do listy zapytania · <a href="#/zapytanie">Przejdź do zapytania</a>'); }
    saveInquiry();
    document.querySelectorAll(`[data-add="${CSS.escape(sku)}"]`).forEach(syncAddBtn);
  }
  function syncAddBtn(btn) {
    const sku = btn.dataset.add, inn = !!inquiry[sku];
    if (btn.classList.contains("add-btn")) {
      btn.classList.toggle("in", inn);
      btn.innerHTML = inn ? ICON_CHECK : ICON_PLUS;
      btn.setAttribute("aria-label", inn ? "Na liście zapytania" : "Dodaj do zapytania");
    } else {
      btn.textContent = inn ? "✓ Na liście zapytania" : "Dodaj do listy zapytania";
    }
  }

  let toastTimer;
  function toast(html) {
    const t = $("#toast");
    t.innerHTML = html; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 3200);
  }

  // ---------- Komponenty ----------
  function card(p) {
    const tag = p.cats.includes("amg") ? "AMG" : "";
    return `<article class="card">
      <a href="#/produkt/${encodeURIComponent(p.sku)}" class="ph">${tag ? `<span class="tag">${tag}</span>` : ""}<img loading="lazy" src="${esc(img(p))}" alt="${esc(p.name)}"></a>
      <div class="body">
        <div class="sku">${esc(fmtSku(p.sku))}</div>
        <a href="#/produkt/${encodeURIComponent(p.sku)}" class="name">${esc(p.name)}</a>
        <div class="foot">${priceHtml(p)}<button class="add-btn" data-add="${esc(p.sku)}" aria-label="Dodaj do zapytania">${ICON_PLUS}</button></div>
      </div>
    </article>`;
  }
  const crumbs = (items) =>
    `<nav class="crumbs" aria-label="Ścieżka">${items
      .map((it, i) => (it[1] ? `<a href="${it[1]}">${esc(it[0])}</a>` : `<span>${esc(it[0])}</span>`) + (i < items.length - 1 ? '<span class="sep">/</span>' : ""))
      .join("")}</nav>`;

  function setTitle(t) { document.title = t ? `${t} | Sklep SAGA Mercedes-Benz` : "Sklep z akcesoriami Mercedes-Benz | SAGA"; }

  // ---------- Widoki ----------
  function viewHome() {
    setTitle("");
    const usedCovers = new Set();
    const catTiles = CATS.map((c) => {
      const items = PRODUCTS.filter((p) => p.cats.includes(c.slug));
      // unikalna okładka; preferuj produkt, którego główną kategorią jest ta kategoria
      const cover = items.find((p) => p.cats[0] === c.slug && !usedCovers.has(p.images[0]) && p.price != null)
        || items.find((p) => !usedCovers.has(p.images[0])) || items[0];
      if (cover) usedCovers.add(cover.images[0]);
      return items.length ? `<a class="cat-tile" href="#/kategoria/${c.slug}">
        <div class="ph">${cover ? `<img loading="lazy" src="${esc(img(cover))}" alt="">` : ""}</div>
        <div class="cap"><b>${esc(c.name)}</b><span>${items.length} ${plural(items.length)}</span></div></a>` : "";
    }).join("");
    const featured = pickFeatured(8);
    return `
    <section class="hero">
      <div class="hero-bg" style="background-image:url('assets/img/Elegancka-flota-Mercedes-Benz-Certified-1920x724.png')"></div>
      <div class="wrap">
        <div class="eyebrow">SAGA · Autoryzowany Dealer Mercedes-Benz</div>
        <h1>Oryginalne akcesoria Mercedes&#8209;Benz</h1>
        <p>Dobierzemy akcesoria do Twojego samochodu, zamówimy je i zamontujemy w naszym serwisie w Rudzie Śląskiej lub Świerklanach.</p>
        <div class="hero-cta">
          <a class="btn btn-primary" href="#/kategoria/wnetrze">Przeglądaj katalog →</a>
          <a class="btn btn-outline" href="#model">Wybierz swój model</a>
        </div>
      </div>
    </section>

    <section class="section-tight"><div class="wrap">
      <div class="usp">
        <div><b>Oryginalne akcesoria</b><span>Wyłącznie produkty Mercedes-Benz z gwarancją producenta.</span></div>
        <div><b>Dobór po numerze VIN</b><span>Sprawdzimy kompatybilność z Twoim samochodem.</span></div>
        <div><b>Montaż w serwisie SAGA</b><span>Zamontujemy akcesoria podczas wizyty serwisowej.</span></div>
        <div><b>Odbiór w salonie</b><span>Ruda Śląska lub Świerklany k. Rybnika.</span></div>
      </div>
    </div></section>

    <section class="section" style="padding-top:32px"><div class="wrap">
      <div class="section-head"><div><div class="eyebrow">Kategorie</div><h2>Czego szukasz?</h2></div></div>
      <div class="cat-grid">${catTiles}</div>
    </div></section>

    <section class="section" id="model" style="padding-top:0"><div class="wrap">
      <div class="section-head"><div><div class="eyebrow">Akcesoria według modelu</div><h2>Wybierz swój model</h2><p>Pokażemy akcesoria kompatybilne z Twoim Mercedesem.</p></div></div>
      <div class="chips">${MODELS.map((m) => `<a class="chip" href="#/model/${encodeURIComponent(m)}">${esc(m)}<small>${MODEL_COUNTS[m]}</small></a>`).join("")}</div>
    </div></section>

    <section class="section" style="padding-top:0"><div class="wrap">
      <div class="section-head"><div><div class="eyebrow">Polecane</div><h2>Wybrane akcesoria</h2></div><a class="btn btn-outline btn-sm" href="#/kategoria/dywaniki">Zobacz więcej →</a></div>
      <div class="grid">${featured.map(card).join("")}</div>
    </div></section>

    <section class="section" style="padding-top:0"><div class="wrap">
      <div class="section-head"><div><div class="eyebrow">Jak to działa</div><h2>Zamówienie w 4 krokach</h2></div><a class="btn btn-ghost" href="#/jak-zamawiac">Szczegóły →</a></div>
      ${stepsHtml()}
    </div></section>

    ${salonsHtml()}`;
  }

  function pickFeatured(n) {
    const out = [], used = new Set();
    // po jednym z każdej kategorii, potem reszta — tylko z ceną i zdjęciem
    const pool = PRODUCTS.filter((p) => p.price != null && p.images.length);
    CATS.forEach((c) => { const p = pool.find((x) => x.cats.includes(c.slug) && !used.has(x.sku)); if (p) { out.push(p); used.add(p.sku); } });
    for (const p of pool) { if (out.length >= n) break; if (!used.has(p.sku)) { out.push(p); used.add(p.sku); } }
    return out.slice(0, n);
  }

  function stepsHtml() {
    return `<div class="steps">
      <div class="step"><div class="n">1</div><b>Wybierz akcesoria</b><span>Dodaj produkty do listy zapytania lub zapytaj o jeden produkt.</span></div>
      <div class="step"><div class="n">2</div><b>Wyślij zapytanie</b><span>Podaj model lub VIN — sprawdzimy kompatybilność i dostępność.</span></div>
      <div class="step"><div class="n">3</div><b>Otrzymaj ofertę</b><span>Doradca działu części potwierdzi cenę i termin realizacji.</span></div>
      <div class="step"><div class="n">4</div><b>Odbiór lub montaż</b><span>Odbierz w salonie lub umów montaż w serwisie SAGA.</span></div>
    </div>`;
  }

  function salonsHtml() {
    return `<section class="section" style="padding-top:0"><div class="wrap">
      <div class="section-head"><div><div class="eyebrow">Odbiór i montaż</div><h2>Nasze salony</h2></div></div>
      <div class="salons">
        <div class="salon"><div class="eyebrow">Ruda Śląska</div><h3>SAGA Mercedes-Benz</h3><p>ul. Szyb Barbary 3, Ruda Śląska</p><p><a href="${PHONE_HREF}">${PHONE}</a></p>
          <div class="hours">Salon: pn.–pt. 8:00–19:00, sob. 8:00–15:00<br>Serwis: pn.–pt. 7:00–19:00, sob. 8:00–15:00</div></div>
        <div class="salon"><div class="eyebrow">Świerklany k. Rybnika</div><h3>SAGA Mercedes-Benz</h3><p>ul. Żorska 39, 44-266 Świerklany</p><p><a href="${PHONE_HREF}">${PHONE}</a></p>
          <div class="hours">Salon: pn.–pt. 8:00–19:00, sob. 8:00–15:00<br>Serwis: pn.–pt. 8:00–19:00, sob. 8:00–15:00</div></div>
      </div>
    </div></section>`;
  }

  // Listing wspólny dla kategorii / modelu / wyszukiwania
  const listState = { key: "", shown: PAGE_SIZE };
  function viewListing({ key, title, eyebrow, lead, crumbsArr, items, cat, sub, model, q }) {
    setTitle(title);
    const params = new URLSearchParams(location.hash.split("?")[1] || "");
    const fModel = model || params.get("model") || "";
    const fPrice = params.get("cena") === "1";
    const sort = params.get("sort") || "polecane";
    if (listState.key !== location.hash.split("?")[0] + "|" + params.toString()) {
      listState.key = location.hash.split("?")[0] + "|" + params.toString();
      listState.shown = PAGE_SIZE;
    }

    let list = items;
    if (fModel && !model) list = list.filter((p) => p.models.includes(fModel));
    if (fPrice) list = list.filter((p) => p.price != null);
    list = list.slice();
    if (sort === "cena-rosnaco") list.sort((a, b) => (a.price ?? 1e9) - (b.price ?? 1e9));
    else if (sort === "cena-malejaco") list.sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
    else if (sort === "nazwa") list.sort((a, b) => a.name.localeCompare(b.name, "pl"));
    else list.sort((a, b) => (b.price != null) - (a.price != null) || a.idx - b.idx);

    // podkategorie
    let subHtml = "";
    if (cat) {
      const all = PRODUCTS.filter((p) => p.cats.includes(cat));
      const counts = {};
      all.forEach((p) => (p.subs[cat] || []).forEach((s) => (counts[s] = (counts[s] || 0) + 1)));
      const names = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
      if (names.length) {
        subHtml = `<div class="block"><h4>${esc(CAT_BY_SLUG[cat].name)}</h4><div class="sub-list">
          <a href="#/kategoria/${cat}" class="${!sub ? "on" : ""}">Wszystkie <span>${all.length}</span></a>
          ${names.map((n) => `<a href="#/kategoria/${cat}/${encodeURIComponent(slugify(n))}" class="${sub === n ? "on" : ""}">${esc(n)} <span>${counts[n]}</span></a>`).join("")}
        </div></div>`;
      }
    } else {
      subHtml = `<div class="block"><h4>Kategorie</h4><div class="sub-list">${CATS.map((c) => `<a href="#/kategoria/${c.slug}">${esc(c.name)}</a>`).join("")}</div></div>`;
    }
    const modelOpts = MODELS.map((m) => `<option value="${esc(m)}" ${m === fModel ? "selected" : ""}>${esc(m)}</option>`).join("");
    const modelBlock = model
      ? `<div class="block"><h4>Model</h4><div class="sub-list">${MODELS.map((m) => `<a href="#/model/${encodeURIComponent(m)}" class="${m === model ? "on" : ""}">${esc(m)} <span>${MODEL_COUNTS[m]}</span></a>`).join("")}</div></div>`
      : `<div class="block"><h4>Twój model</h4><select class="select" id="fModel"><option value="">Wszystkie modele</option>${modelOpts}</select></div>`;

    const shown = list.slice(0, listState.shown);
    return `
    <div class="page-head"><div class="wrap">
      ${crumbs(crumbsArr)}
      <div class="eyebrow">${esc(eyebrow || "")}</div>
      <h1 style="font-size:clamp(34px,4.4vw,60px);margin-top:8px">${esc(title)}</h1>
      ${lead ? `<p class="muted" style="max-width:640px;margin:14px 0 0">${esc(lead)}</p>` : ""}
    </div></div>
    <div class="wrap"><div class="listing">
      <aside class="side" id="side">
        ${subHtml}
        ${modelBlock}
        <div class="block"><h4>Filtry</h4><label class="check"><input type="checkbox" id="fPrice" ${fPrice ? "checked" : ""}> Tylko z ceną katalogową</label></div>
        <div class="block" style="border:0"><h4>Potrzebujesz pomocy?</h4><p class="muted" style="font-size:14px">Dobierzemy akcesoria po numerze VIN.</p><a class="btn btn-outline btn-sm" href="${esc(contactLink("Dobór akcesoriów po VIN"))}" rel="noopener">Zapytaj doradcę</a></div>
      </aside>
      <section>
        <div class="toolbar">
          <button class="btn btn-outline btn-sm filters-toggle" id="filtersToggle">Filtry i kategorie</button>
          <span class="count">${list.length} ${plural(list.length)}${q ? ` dla „${esc(q)}”` : ""}</span>
          <select class="select" id="fSort" aria-label="Sortowanie">
            <option value="polecane" ${sort === "polecane" ? "selected" : ""}>Polecane</option>
            <option value="cena-rosnaco" ${sort === "cena-rosnaco" ? "selected" : ""}>Cena: od najniższej</option>
            <option value="cena-malejaco" ${sort === "cena-malejaco" ? "selected" : ""}>Cena: od najwyższej</option>
            <option value="nazwa" ${sort === "nazwa" ? "selected" : ""}>Nazwa A–Z</option>
          </select>
        </div>
        ${shown.length ? `<div class="grid cols-3">${shown.map(card).join("")}</div>` : `<div class="empty">Brak produktów spełniających kryteria.<br><br><a class="btn btn-outline btn-sm" href="${esc(contactLink(q ? "Zapytanie o produkt: " + q : "Zapytanie o akcesoria"))}" rel="noopener">Zapytaj dział części</a></div>`}
        ${list.length > shown.length ? `<div class="more"><button class="btn btn-outline" id="moreBtn">Pokaż więcej (${list.length - shown.length})</button></div>` : ""}
      </section>
    </div></div>`;
  }
  const plural = (n) => (n === 1 ? "produkt" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "produkty" : "produktów");

  function bindListing() {
    const setParam = (k, v) => {
      const [path, qs] = location.hash.split("?");
      const params = new URLSearchParams(qs || "");
      if (v) params.set(k, v); else params.delete(k);
      const s = params.toString();
      location.hash = path + (s ? "?" + s : "");
    };
    const fm = $("#fModel"); if (fm) fm.onchange = () => setParam("model", fm.value);
    const fp = $("#fPrice"); if (fp) fp.onchange = () => setParam("cena", fp.checked ? "1" : "");
    const fs = $("#fSort"); if (fs) fs.onchange = () => setParam("sort", fs.value === "polecane" ? "" : fs.value);
    const mb = $("#moreBtn"); if (mb) mb.onclick = () => { listState.shown += PAGE_SIZE; render(true); };
    const ft = $("#filtersToggle"); if (ft) ft.onclick = () => $("#side").classList.toggle("open");
  }

  function viewProduct(sku) {
    const p = BY_SKU[sku];
    if (!p) return viewNotFound();
    setTitle(p.name);
    const cat = CAT_BY_SLUG[p.cats[0]];
    const sub = cat && (p.subs[cat.slug] || [])[0];
    const imgs = p.images.length ? p.images : ["assets/img/placeholder.svg"];
    const related = PRODUCTS.filter((x) => x.sku !== p.sku && cat && x.cats.includes(cat.slug) && (!sub || (x.subs[cat.slug] || []).includes(sub))).slice(0, 4);
    const subject = `${p.name} (nr kat. ${p.sku})`;
    const props = p.props.filter(([k]) => !/^ciężar$|^Wymiary opakowania/i.test(k));
    return `
    <div class="wrap">
      <div style="padding-top:28px">${crumbs([["Sklep", "#/"], ...(cat ? [[cat.name, "#/kategoria/" + cat.slug]] : []), ...(sub ? [[sub, `#/kategoria/${cat.slug}/${slugify(sub)}`]] : []), [p.name]])}</div>
      <div class="pdp">
        <div class="gallery">
          <div class="main"><img id="mainImg" src="${esc(imgs[0])}" alt="${esc(p.name)}"></div>
          ${imgs.length > 1 ? `<div class="thumbs">${imgs.map((s, i) => `<button class="${i === 0 ? "on" : ""}" data-img="${esc(s)}" aria-label="Zdjęcie ${i + 1}"><img src="${esc(s)}" alt=""></button>`).join("")}</div>` : ""}
        </div>
        <div class="pdp-info">
          <div class="eyebrow">Oryginalne akcesoria Mercedes-Benz${p.cats.includes("amg") ? " · AMG" : ""}</div>
          <h1>${esc(p.name)}</h1>
          <div class="pdp-meta"><span>Numer katalogowy: <b>${esc(p.sku)}</b></span>${p.models.length ? `<span>Pasuje do: <b>${esc(p.models.slice(0, 4).join(", "))}${p.models.length > 4 ? "…" : ""}</b></span>` : ""}</div>
          <div class="pdp-price">
            ${p.price != null ? `<span class="price">${fmt.format(p.price)}</span><div class="note">Cena katalogowa brutto (z VAT). Ostateczną cenę i termin potwierdza dział części SAGA.</div>` : `<span class="price ask" style="font-size:24px">Cena na zapytanie</span><div class="note">Przygotujemy ofertę z uwzględnieniem kompatybilności z Twoim samochodem.</div>`}
            <div class="avail ${p.available ? "" : "order"}">${p.available ? "Dostępny — realizacja 2–5 dni roboczych" : "Na zamówienie — termin potwierdzimy w ofercie"}</div>
          </div>
          <div class="pdp-cta">
            <a class="btn btn-primary btn-block" href="${esc(contactLink("Zapytanie: " + subject))}" rel="noopener">Zapytaj o ten produkt</a>
            <div class="row">
              <button class="btn btn-outline" data-add="${esc(p.sku)}">Dodaj do listy zapytania</button>
              <a class="btn btn-outline" href="${PHONE_HREF}">Zadzwoń: ${PHONE}</a>
            </div>
          </div>
          <div class="perks">
            <div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg><span>Oryginalny produkt Mercedes-Benz objęty gwarancją producenta</span></div>
            <div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5z"/></svg><span>Montaż w serwisie SAGA w Rudzie Śląskiej lub Świerklanach</span></div>
            <div><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 7h13v10H3zM16 10h3l2 3v4h-5z"/><circle cx="7" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/></svg><span>Odbiór osobisty w salonie lub wysyłka kurierem</span></div>
          </div>
        </div>
      </div>
      <div class="tabs">
        <div class="pdp-sections">
          <div>
            ${p.description ? `<h3>Opis</h3><div class="desc">${esc(p.description).replace(/\.(?=[A-ZŁŚŻŹĆ])/g, ".<br><br>")}</div>` : ""}
            ${props.length ? `<h3 style="margin-top:40px">Dane techniczne</h3><table class="spec"><tbody>
              <tr><th>Numer katalogowy</th><td>${esc(p.sku)}</td></tr>
              ${props.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>` : ""}
          </div>
          <div>
            ${p.compat.length ? `<h3>Kompatybilność <span class="muted" style="font-size:16px">(${p.compat.length})</span></h3>
              <div class="compat-wrap" id="compatWrap"><ul class="compat">${p.compat.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></div>
              ${p.compat.length > 20 ? `<button class="btn btn-ghost" id="compatMore" style="margin-top:8px;padding-left:0">Pokaż wszystkie modele ↓</button>` : ""}
              <p class="small-print">Nie masz pewności? <a href="${esc(contactLink("Sprawdzenie kompatybilności po VIN: " + subject))}" rel="noopener">Sprawdzimy kompatybilność po numerze VIN</a>.</p>`
              : `<h3>Kompatybilność</h3><p class="muted">Skontaktuj się z nami, a sprawdzimy dopasowanie do Twojego samochodu po numerze VIN.</p>`}
          </div>
        </div>
      </div>
      ${related.length ? `<section class="section" style="padding-top:40px"><div class="section-head"><div><div class="eyebrow">Podobne</div><h2>Może Cię zainteresować</h2></div></div><div class="grid">${related.map(card).join("")}</div></section>` : `<div style="height:60px"></div>`}
    </div>`;
  }
  function bindProduct() {
    document.querySelectorAll(".thumbs button").forEach((b) => (b.onclick = () => {
      $("#mainImg").src = b.dataset.img;
      document.querySelectorAll(".thumbs button").forEach((x) => x.classList.toggle("on", x === b));
    }));
    const cm = $("#compatMore");
    if (cm) cm.onclick = () => { $("#compatWrap").classList.add("open"); cm.remove(); };
    else { const w = $("#compatWrap"); if (w) w.classList.add("open"); }
  }

  function viewInquiry() {
    setTitle("Lista zapytania");
    const items = Object.entries(inquiry).map(([sku, q]) => [BY_SKU[sku], q]).filter(([p]) => p);
    const total = items.reduce((s, [p, q]) => s + (p.price || 0) * q, 0);
    const hasAsk = items.some(([p]) => p.price == null);
    const list = items.length
      ? items.map(([p, q]) => `<div class="inq-item">
          <a class="ph" href="#/produkt/${encodeURIComponent(p.sku)}"><img src="${esc(img(p))}" alt=""></a>
          <div><a class="nm" href="#/produkt/${encodeURIComponent(p.sku)}">${esc(p.name)}</a><div class="sm">Nr kat. ${esc(p.sku)} · ${p.price != null ? fmt.format(p.price) : "cena na zapytanie"}</div>
            <button class="link-btn" data-rm="${esc(p.sku)}" style="margin-top:6px">Usuń</button></div>
          <div class="right"><div class="qty"><button data-dec="${esc(p.sku)}" aria-label="Mniej">−</button><span>${q}</span><button data-inc="${esc(p.sku)}" aria-label="Więcej">+</button></div></div>
        </div>`).join("")
      : `<div class="empty">Twoja lista zapytania jest pusta.<br><br><a class="btn btn-outline btn-sm" href="#/">Przeglądaj akcesoria</a></div>`;
    return `
    <div class="page-head"><div class="wrap">${crumbs([["Sklep", "#/"], ["Lista zapytania"]])}<h1 style="font-size:clamp(34px,4.4vw,60px)">Lista zapytania</h1>
      <p class="muted" style="max-width:640px;margin:14px 0 0">Wyślij nam listę wybranych akcesoriów — doradca działu części potwierdzi kompatybilność, dostępność i cenę, a następnie umówi odbiór lub montaż.</p></div></div>
    <div class="wrap"><div class="inq">
      <section>${list}
        ${items.length ? `<div style="display:flex;justify-content:space-between;padding:20px 0;font-size:15px"><span class="muted">Suma wg cen katalogowych${hasAsk ? " (bez pozycji na zapytanie)" : ""}</span><span class="price">${fmt.format(total)}</span></div>` : ""}
      </section>
      <aside class="panel">
        <h3>Wyślij zapytanie</h3>
        <p class="muted" style="font-size:14px">Odpowiemy w dniu roboczym.</p>
        <form id="inqForm">
          <div class="form-row"><label for="fName">Imię i nazwisko</label><input class="input" id="fName" required autocomplete="name"></div>
          <div class="form-row"><label for="fPhone">Telefon</label><input class="input" id="fPhone" type="tel" required autocomplete="tel"></div>
          <div class="form-row"><label for="fMail">E-mail</label><input class="input" id="fMail" type="email" autocomplete="email"></div>
          <div class="form-row"><label for="fVin">Model lub numer VIN (opcjonalnie)</label><input class="input" id="fVin"></div>
          <div class="form-row"><label for="fSalon">Salon</label><select class="select" id="fSalon"><option>SAGA Mercedes-Benz Ruda Śląska</option><option>SAGA Mercedes-Benz Świerklany k. Rybnika</option></select></div>
          <div class="form-row"><label for="fNote">Uwagi (np. montaż w serwisie)</label><textarea class="input" id="fNote"></textarea></div>
          <button class="btn btn-primary btn-block" type="submit" ${items.length ? "" : "disabled"}>Wyślij zapytanie e-mailem</button>
          <a class="btn btn-outline btn-block" style="margin-top:10px" href="${esc(contactLink(items.length ? "Lista zapytania: " + items.map(([p, q]) => `${p.sku} x${q}`).join(", ") : "Zapytanie o akcesoria"))}" rel="noopener">Lub przez formularz kontaktowy</a>
        </form>
        <p class="small-print">Wysłanie zapytania nie jest zamówieniem i do niczego nie zobowiązuje. Administratorem danych jest SAGA-ICS Sp. z o.o. z siedzibą w Rudzie Śląskiej. Szczegóły w <a href="https://rcm-saga.pl/polityka-prywatnosci/" rel="noopener">polityce prywatności</a>.</p>
      </aside>
    </div></div>`;
  }
  function bindInquiry() {
    document.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { delete inquiry[b.dataset.rm]; saveInquiry(); render(true); }));
    document.querySelectorAll("[data-inc]").forEach((b) => (b.onclick = () => { inquiry[b.dataset.inc]++; saveInquiry(); render(true); }));
    document.querySelectorAll("[data-dec]").forEach((b) => (b.onclick = () => { const k = b.dataset.dec; if (--inquiry[k] <= 0) delete inquiry[k]; saveInquiry(); render(true); }));
    const f = $("#inqForm");
    if (f) f.onsubmit = (e) => {
      e.preventDefault();
      const items = Object.entries(inquiry).map(([sku, q]) => [BY_SKU[sku], q]).filter(([p]) => p);
      const lines = items.map(([p, q], i) => `${i + 1}. ${p.name}\n   Nr kat.: ${p.sku} | Ilość: ${q} | ${p.price != null ? fmt.format(p.price) : "cena na zapytanie"}`);
      const body = [
        "Dzień dobry,", "", "proszę o ofertę na poniższe akcesoria Mercedes-Benz:", "", ...lines, "",
        `Imię i nazwisko: ${$("#fName").value}`, `Telefon: ${$("#fPhone").value}`, `E-mail: ${$("#fMail").value}`,
        `Model / VIN: ${$("#fVin").value}`, `Salon: ${$("#fSalon").value}`, `Uwagi: ${$("#fNote").value}`, "",
        "Wysłano ze sklepu internetowego SAGA Mercedes-Benz.",
      ].join("\n");
      location.href = `mailto:${INQ_EMAIL}?subject=${encodeURIComponent("Zapytanie o akcesoria — sklep internetowy")}&body=${encodeURIComponent(body)}`;
    };
  }

  function viewHowTo() {
    setTitle("Jak zamawiać");
    return `<div class="page-head"><div class="wrap">${crumbs([["Sklep", "#/"], ["Jak zamawiać"]])}<h1 style="font-size:clamp(34px,4.4vw,60px)">Jak zamawiać</h1></div></div>
    <div class="wrap"><div style="padding-top:40px">${stepsHtml()}</div>
    <div class="prose">
      <p>Akcesoria Mercedes-Benz są często dopasowane do konkretnej wersji samochodu — modelu, nadwozia, roku produkcji czy strony kierownicy. Dlatego każde zamówienie potwierdza doradca działu części SAGA, który sprawdza kompatybilność po numerze VIN.</p>
      <h2>Zapytanie i oferta</h2>
      <ol>
        <li>Wybierz produkt i kliknij <strong>„Zapytaj o ten produkt”</strong> albo dodaj kilka produktów do <strong>listy zapytania</strong>.</li>
        <li>Podaj dane kontaktowe oraz model lub numer VIN samochodu.</li>
        <li>Doradca przygotuje ofertę z potwierdzoną ceną i terminem dostępności — zwykle w ciągu jednego dnia roboczego.</li>
      </ol>
      <h2>Ceny</h2>
      <p>Prezentowane ceny są cenami katalogowymi brutto (z VAT). Ostateczna cena, ewentualne promocje oraz koszt montażu są potwierdzane w ofercie.</p>
      <h2>Odbiór, wysyłka i montaż</h2>
      <p>Zamówione akcesoria możesz odebrać w salonie w <strong>Rudzie Śląskiej</strong> (ul. Szyb Barbary 3) lub w <strong>Świerklanach</strong> (ul. Żorska 39). Na życzenie wyślemy je kurierem. Akcesoria wymagające montażu zamontujemy w naszym serwisie — termin ustalimy razem z ofertą.</p>
      <h2>Kontakt</h2>
      <p>Dział części i akcesoriów: <a href="${PHONE_HREF}"><strong>${PHONE}</strong></a> · <a href="mailto:${INQ_EMAIL}">${INQ_EMAIL}</a><br>
      Możesz też skorzystać z <a href="${esc(contactLink("Zapytanie o akcesoria"))}" rel="noopener" style="text-decoration:underline">formularza kontaktowego</a>.</p>
    </div></div>`;
  }

  function viewNotFound() {
    setTitle("Nie znaleziono");
    return `<div class="wrap"><div class="empty" style="margin:80px 0">Nie znaleziono strony lub produktu.<br><br><a class="btn btn-outline btn-sm" href="#/">Wróć do sklepu</a></div></div>`;
  }

  // ---------- Router ----------
  function route() {
    const [path, qs] = (location.hash.replace(/^#/, "") || "/").split("?");
    const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
    const params = new URLSearchParams(qs || "");
    if (!parts.length) return { html: viewHome() };
    switch (parts[0]) {
      case "kategoria": {
        const c = CAT_BY_SLUG[parts[1]];
        if (!c) return { html: viewNotFound() };
        let items = PRODUCTS.filter((p) => p.cats.includes(c.slug));
        let sub = null;
        if (parts[2]) {
          const all = new Set(); items.forEach((p) => (p.subs[c.slug] || []).forEach((s) => all.add(s)));
          sub = [...all].find((s) => slugify(s) === parts[2]) || null;
          if (sub) items = items.filter((p) => (p.subs[c.slug] || []).includes(sub));
        }
        return { html: viewListing({ title: sub || c.name, eyebrow: sub ? c.name : "Akcesoria Mercedes-Benz", lead: sub ? "" : c.lead, crumbsArr: [["Sklep", "#/"], ...(sub ? [[c.name, "#/kategoria/" + c.slug], [sub]] : [[c.name]])], items, cat: c.slug, sub }), bind: bindListing };
      }
      case "model": {
        const m = parts[1];
        const items = PRODUCTS.filter((p) => p.models.includes(m));
        return { html: viewListing({ title: `Akcesoria do ${m}`, eyebrow: "Akcesoria według modelu", lead: "Produkty kompatybilne z wybranym modelem. Dokładne dopasowanie do wersji nadwozia sprawdzimy po numerze VIN.", crumbsArr: [["Sklep", "#/"], ["Modele", "#/"], [m]], items, model: m }), bind: bindListing };
      }
      case "szukaj": {
        const q = (params.get("q") || "").trim();
        const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
        const items = terms.length ? PRODUCTS.filter((p) => terms.every((t) => p.hay.includes(t))) : [];
        return { html: viewListing({ title: "Wyniki wyszukiwania", eyebrow: "Szukaj", crumbsArr: [["Sklep", "#/"], ["Szukaj"]], items, q }), bind: bindListing };
      }
      case "produkt": return { html: viewProduct(parts[1]), bind: bindProduct };
      case "zapytanie": return { html: viewInquiry(), bind: bindInquiry };
      case "jak-zamawiac": return { html: viewHowTo() };
      default: return { html: viewNotFound() };
    }
  }

  let lastPath = "";
  function render(keepScroll) {
    if (location.hash === "#model") { location.hash = "#/"; setTimeout(() => { const el = document.getElementById("model"); if (el) el.scrollIntoView({ behavior: "smooth" }); }, 50); return; }
    const app = $("#app");
    if (!PRODUCTS.length) { app.innerHTML = '<div class="loading">Brak danych katalogu.</div>'; return; }
    const r = route();
    app.innerHTML = r.html;
    if (r.bind) r.bind();
    document.querySelectorAll("[data-add]").forEach((b) => { syncAddBtn(b); b.onclick = (e) => { e.preventDefault(); toggleInquiry(b.dataset.add); }; });
    const path = location.hash.split("?")[0];
    if (!keepScroll && path !== lastPath) window.scrollTo(0, 0);
    lastPath = path;
    // aktywna kategoria w menu
    const cur = (location.hash.match(/^#\/kategoria\/([^/?]+)/) || [])[1];
    document.querySelectorAll("#navMenu a").forEach((a) => a.classList.toggle("on", a.dataset.cat === cur));
    $("#navMenu").classList.remove("open");
  }

  // ---------- Start ----------
  function init() {
    const present = CATS.filter((c) => PRODUCTS.some((p) => p.cats.includes(c.slug)));
    $("#navMenu").innerHTML = present.map((c) => `<a href="#/kategoria/${c.slug}" data-cat="${c.slug}">${esc(c.name)}</a>`).join("");
    $("#footCats").innerHTML = present.map((c) => `<li><a href="#/kategoria/${c.slug}">${esc(c.name)}</a></li>`).join("");
    $("#year").textContent = new Date().getFullYear();
    $("#burger").onclick = () => { const m = $("#navMenu"); m.classList.toggle("open"); $("#burger").setAttribute("aria-expanded", m.classList.contains("open")); };
    const doSearch = (v) => { v = v.trim(); if (v) location.hash = "#/szukaj?q=" + encodeURIComponent(v); };
    $("#searchForm").onsubmit = (e) => { e.preventDefault(); doSearch($("#q").value); };
    $("#mSearchForm").onsubmit = (e) => { e.preventDefault(); doSearch($("#mq").value); };
    saveInquiry();
    window.addEventListener("hashchange", () => render(false));
    render(false);
  }
  init();
})();
