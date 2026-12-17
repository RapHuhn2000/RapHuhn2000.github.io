(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const CACHE_KEY = "hub.repos.v1";
  const CACHE_MS = 10 * 60 * 1000;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Farben und Icons nur als Deko-Fallback, es wird keine Programmiersprache angezeigt */
  const LANG_COLORS = { Dart: "#ff7a3c", Kotlin: "#e8573f", Java: "#ffb347", JavaScript: "#f2a33a" };
  const FALLBACK_COLORS = ["#ff7a3c", "#f2a33a", "#e8573f", "#ffb347", "#ff9248"];

  /* Texte der Oberfläche */
  const T = {
    de: {
      eyebrow: "Projekt-Hub", theme: "Hell / Dunkel", search: "Projekt suchen …",
      projects: "Projekte", free: "Gratis", open: "Webseite öffnen", code: "Code",
      footer: "Gebaut mit Liebe und ein bisschen Glut · Neue Projekte erscheinen automatisch",
      asOf: "Stand: ", stale: "Offline-Stand, wird beim nächsten Besuch aktualisiert",
      none: "Noch keine Projekte mit Webseite gefunden.", noMatch: "Nichts gefunden.",
      error: "Die Projekte konnten gerade nicht geladen werden. Bitte später erneut versuchen.",
      today: "heute aktualisiert", yesterday: "gestern aktualisiert",
      days: (n) => `vor ${n} Tagen`, months: (n) => `vor ${n} Monaten`, years: (n) => `vor ${n} Jahren`, locale: "de-DE"
    },
    en: {
      eyebrow: "Project hub", theme: "Light / Dark", search: "Search projects …",
      projects: "Projects", free: "Free", open: "Open website", code: "Code",
      footer: "Built with love and a little glow · New projects appear automatically",
      asOf: "Updated: ", stale: "Offline copy, refreshed on your next visit",
      none: "No projects with a website found yet.", noMatch: "Nothing found.",
      error: "The projects could not be loaded right now. Please try again later.",
      today: "updated today", yesterday: "updated yesterday",
      days: (n) => `${n} days ago`, months: (n) => `${n} months ago`, years: (n) => `${n} years ago`, locale: "en-GB"
    }
  };

  /* Sprache: gespeichert, sonst Browser */
  let lang = localStorage.getItem("hub.lang") || ((navigator.language || "de").toLowerCase().startsWith("de") ? "de" : "en");
  const t = (k) => T[lang][k];
  /* Konfig-Text in der aktuellen Sprache, sonst deutsch */
  const tr = (o, k) => (lang === "en" && o && o[k + "_en"]) || (o && o[k]) || "";

  /* Theme */
  const saved = localStorage.getItem("hub.theme");
  if (saved) document.documentElement.dataset.theme = saved;
  $("#themeBtn").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("hub.theme", next);
  });

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
  const ago = (iso) => {
    const d = (Date.now() - new Date(iso)) / 864e5;
    if (d < 1) return t("today");
    if (d < 2) return t("yesterday");
    if (d < 30) return t("days")(Math.floor(d));
    if (d < 365) return t("months")(Math.floor(d / 30));
    return t("years")(Math.floor(d / 365));
  };

  async function loadConfig() {
    const r = await fetch("hub.config.json", { cache: "no-cache" });
    if (!r.ok) throw new Error("Config fehlt");
    return r.json();
  }

  async function loadRepos(user) {
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch {}
    if (cached && cached.user === user && Date.now() - cached.t < CACHE_MS) return { repos: cached.repos, t: cached.t };
    try {
      const r = await fetch(`https://api.github.com/users/${user}/repos?per_page=100&sort=pushed`, { headers: { Accept: "application/vnd.github+json" } });
      if (!r.ok) throw new Error("API " + r.status);
      const repos = await r.json();
      localStorage.setItem(CACHE_KEY, JSON.stringify({ user, t: Date.now(), repos }));
      return { repos, t: Date.now() };
    } catch (e) {
      if (cached && cached.user === user) return { repos: cached.repos, t: cached.t, stale: true };
      throw e;
    }
  }

  /* Repos -> Projekte. Nur Repos mit Webseite kommen durch. */
  function buildProjects(cfg, repos) {
    const hidden = new Set((cfg.hidden || []).map((h) => h.toLowerCase()));
    const ov = cfg.overrides || {};
    const list = [];
    for (const r of repos) {
      const o = ov[r.name] || {};
      if (hidden.has(r.name.toLowerCase()) || o.hidden) continue;
      if (r.fork && !cfg.showForks) continue;
      if (r.archived && !cfg.showArchived) continue;
      const url = safeUrl(o.url) || safeUrl(r.homepage) || (r.has_pages ? `https://${cfg.username.toLowerCase()}.github.io/${r.name}/` : "");
      if (!url) continue; // keine Webseite: nicht anzeigen
      list.push({ name: r.name, o, ghDesc: r.description || "", fallbackAccent: LANG_COLORS[r.language] || "", url, code: r.html_url, pushed: r.pushed_at });
    }
    for (const x of cfg.extraProjects || []) {
      if (!safeUrl(x.url)) continue;
      list.push({ name: x.title, o: x, ghDesc: "", fallbackAccent: "", url: x.url, code: safeUrl(x.code), pushed: x.date || "" });
    }
    const pins = (cfg.pinned || []).map((p) => p.toLowerCase());
    const rank = (p) => { const i = pins.indexOf(p.name.toLowerCase()); return i < 0 ? 999 : i; };
    list.sort((a, b) => rank(a) - rank(b) || new Date(b.pushed || 0) - new Date(a.pushed || 0));
    list.forEach((p, i) => { p.accent = p.o.accent || p.fallbackAccent || FALLBACK_COLORS[i % FALLBACK_COLORS.length]; });
    return list;
  }

  function cardHtml(p) {
    const title = p.o.title || p.name, desc = tr(p.o, "description") || p.ghDesc, badge = tr(p.o, "badge");
    return `<article class="card" style="--c:${esc(p.accent)}" data-name="${esc((title + " " + desc).toLowerCase())}">
      <div class="card-head"><div class="icon">${esc(p.o.icon || "✨")}</div><h2>${esc(title)}</h2>${badge ? `<span class="badge">${esc(badge)}</span>` : ""}</div>
      <p class="desc">${esc(desc)}</p>
      ${p.pushed ? `<div class="meta"><span>${esc(ago(p.pushed))}</span></div>` : ""}
      <div class="actions"><a class="btn main" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(t("open"))}</a>${p.code ? `<a class="btn ghost" href="${esc(p.code)}" target="_blank" rel="noopener">${esc(t("code"))}</a>` : ""}</div>
    </article>`;
  }

  /* Zahlen hochzählen */
  function countUp(el, to) {
    if (reduce || to < 2) { el.textContent = to; return; }
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 1100);
      el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* Alle festen Texte der Seite in der gewählten Sprache */
  function applyStatic(cfg) {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach((e) => { e.textContent = t(e.dataset.i18n); });
    $("#search").placeholder = t("search");
    $("#themeBtn").title = $("#themeBtn").ariaLabel = t("theme");
    $("#langBtn").textContent = lang === "de" ? "EN" : "DE";
    $("#langBtn").title = lang === "de" ? "Switch to English" : "Auf Deutsch wechseln";
    document.title = `${cfg.title} · ${t("eyebrow")}`;
    $("#tagline").textContent = tr(cfg, "tagline");
    $("#intro").textContent = tr(cfg, "intro");
  }

  let observer = null;
  function render(cfg, projects, meta) {
    applyStatic(cfg);
    const grid = $("#grid");
    grid.innerHTML = projects.map(cardHtml).join("");
    $(".toolbar").hidden = projects.length <= 6;
    $("#stats").innerHTML = `<div class="stat"><b data-n="${projects.length}">0</b><span>${esc(t("projects"))}</span></div><div class="stat"><b>100%</b><span>${esc(t("free"))}</span></div>`;
    document.querySelectorAll("[data-n]").forEach((e) => countUp(e, +e.dataset.n));
    $("#updated").textContent = meta.stale ? t("stale") : t("asOf") + new Date(meta.t).toLocaleString(t("locale"), { dateStyle: "medium", timeStyle: "short" });
    $("#status").textContent = projects.length ? "" : t("none");

    if (observer) observer.disconnect();
    observer = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { const c = e.target; c.style.transitionDelay = (c.dataset.i % 3) * 90 + "ms"; c.classList.add("in"); observer.unobserve(c); setTimeout(() => { c.style.transitionDelay = ""; c.classList.add("tilt"); }, 900); }
    }), { threshold: .12 });
    grid.querySelectorAll(".card").forEach((c, i) => { c.dataset.i = i; observer.observe(c); if (!reduce) enableTilt(c); });
    // Sicherheitsnetz: falls der Beobachter nie auslöst, trotzdem anzeigen
    setTimeout(() => grid.querySelectorAll(".card:not(.in)").forEach((c) => c.classList.add("in")), 2500);
    applySearch();
  }

  /* 3D-Neigung und Lichtfleck */
  function enableTilt(c) {
    let raf = 0;
    c.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        c.style.setProperty("--mx", x * 100 + "%"); c.style.setProperty("--my", y * 100 + "%");
        if (c.classList.contains("tilt")) c.style.transform = `rotateX(${(.5 - y) * 3}deg) rotateY(${(x - .5) * 4}deg) translateY(-3px)`;
      });
    });
    c.addEventListener("pointerleave", () => { cancelAnimationFrame(raf); c.style.transform = ""; });
  }

  function applySearch() {
    const q = $("#search").value.trim().toLowerCase();
    let n = 0;
    document.querySelectorAll(".card").forEach((c) => {
      const ok = !q || c.dataset.name.includes(q);
      c.style.display = ok ? "" : "none"; if (ok) n++;
    });
    if (document.querySelectorAll(".card").length) $("#status").textContent = n ? "" : t("noMatch");
  }

  async function init() {
    const grid = $("#grid");
    grid.innerHTML = '<div class="skeleton"></div>'.repeat(3);
    $("#search").addEventListener("input", applySearch);
    try {
      const cfg = await loadConfig();
      $("#brandName").textContent = cfg.title; $("#heroTitle").textContent = cfg.title;
      $("#ghLink").href = `https://github.com/${cfg.username}`;
      const { repos, t: ts, stale } = await loadRepos(cfg.username);
      const projects = buildProjects(cfg, repos);
      const draw = () => render(cfg, projects, { t: ts, stale });
      $("#langBtn").addEventListener("click", () => {
        lang = lang === "de" ? "en" : "de";
        localStorage.setItem("hub.lang", lang);
        draw();
      });
      draw();
    } catch (e) {
      grid.innerHTML = "";
      $("#status").textContent = t("error");
      console.error(e);
    }
  }
  init();
})();
