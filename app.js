(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const CACHE_KEY = "hub.repos.v1";
  const CACHE_MS = 10 * 60 * 1000;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const LANG_COLORS = { Dart: "#00b4ab", Kotlin: "#a97bff", Java: "#e76f51", JavaScript: "#f7df1e", TypeScript: "#3178c6", Python: "#4b8bbe", HTML: "#e34c26", CSS: "#a259ff", "C#": "#68b04d", Go: "#00add8", Rust: "#dea584" };
  const FALLBACK_COLORS = ["#ff7a3c", "#f2a33a", "#e8573f", "#ffb347", "#ff9248"];
  const LANG_ICONS = { Dart: "🎯", Kotlin: "📱", Java: "☕", JavaScript: "🌐", TypeScript: "🌐", Python: "🐍", HTML: "🖥️", Go: "🐹", Rust: "🦀" };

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
    if (d < 1) return "heute aktualisiert";
    if (d < 2) return "gestern aktualisiert";
    if (d < 30) return `vor ${Math.floor(d)} Tagen`;
    if (d < 365) return `vor ${Math.floor(d / 30)} Monaten`;
    return `vor ${Math.floor(d / 365)} Jahren`;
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
      list.push({
        name: r.name, title: o.title || r.name, description: o.description || r.description || "",
        icon: o.icon || LANG_ICONS[r.language] || "✨", accent: o.accent || "",
        badge: o.badge || "", lang: r.language || "", url, code: r.html_url, pushed: r.pushed_at
      });
    }
    for (const x of cfg.extraProjects || []) {
      if (!safeUrl(x.url)) continue;
      list.push({ name: x.title, title: x.title, description: x.description || "", icon: x.icon || "✨", accent: x.accent || "", badge: x.badge || "", lang: x.lang || "", url: x.url, code: safeUrl(x.code), pushed: x.date || "" });
    }
    const pins = (cfg.pinned || []).map((p) => p.toLowerCase());
    const rank = (p) => { const i = pins.indexOf(p.name.toLowerCase()); return i < 0 ? 999 : i; };
    list.sort((a, b) => rank(a) - rank(b) || new Date(b.pushed || 0) - new Date(a.pushed || 0));
    list.forEach((p, i) => { p.accent = p.accent || LANG_COLORS[p.lang] || FALLBACK_COLORS[i % FALLBACK_COLORS.length]; });
    return list;
  }

  function cardHtml(p) {
    return `<article class="card" style="--c:${esc(p.accent)}" data-name="${esc((p.title + " " + p.description + " " + p.lang).toLowerCase())}" data-lang="${esc(p.lang)}">
      <div class="card-head"><div class="icon">${esc(p.icon)}</div><h2>${esc(p.title)}</h2>${p.badge ? `<span class="badge">${esc(p.badge)}</span>` : ""}</div>
      <p class="desc">${esc(p.description)}</p>
      <div class="meta">${p.lang ? `<span><i class="dot"></i>${esc(p.lang)}</span>` : ""}${p.pushed ? `<span>${esc(ago(p.pushed))}</span>` : ""}</div>
      <div class="actions"><a class="btn main" href="${esc(p.url)}" target="_blank" rel="noopener">Webseite öffnen</a>${p.code ? `<a class="btn ghost" href="${esc(p.code)}" target="_blank" rel="noopener">Code</a>` : ""}</div>
    </article>`;
  }

  /* Zahlen hochzählen */
  function countUp(el, to) {
    if (reduce || to < 2) { el.textContent = to; return; }
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 1100);
      el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function render(cfg, projects, meta) {
    const grid = $("#grid");
    grid.innerHTML = projects.map(cardHtml).join("");
    const langs = [...new Set(projects.map((p) => p.lang).filter(Boolean))].sort();
    $("#chips").innerHTML = ["Alle", ...langs].map((l, i) => `<button class="chip${i ? "" : " on"}" data-l="${i ? esc(l) : ""}">${esc(l)}</button>`).join("");
    $("#stats").innerHTML = `<div class="stat"><b data-n="${projects.length}">0</b><span>Projekte</span></div><div class="stat"><b data-n="${langs.length}">0</b><span>Sprachen</span></div><div class="stat"><b>100%</b><span>Gratis</span></div>`;
    document.querySelectorAll("[data-n]").forEach((e) => countUp(e, +e.dataset.n));
    $("#updated").textContent = meta.stale ? "Offline-Stand, wird beim nächsten Besuch aktualisiert" : "Stand: " + new Date(meta.t).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
    $("#status").textContent = projects.length ? "" : "Noch keine Projekte mit Webseite gefunden.";

    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { const c = e.target; c.style.transitionDelay = (c.dataset.i % 3) * 90 + "ms"; c.classList.add("in"); io.unobserve(c); setTimeout(() => { c.style.transitionDelay = ""; c.classList.add("tilt"); }, 900); }
    }), { threshold: .12 });
    grid.querySelectorAll(".card").forEach((c, i) => { c.dataset.i = i; io.observe(c); if (!reduce) enableTilt(c); });
    bindFilters();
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
        if (c.classList.contains("tilt")) c.style.transform = `rotateX(${(.5 - y) * 8}deg) rotateY(${(x - .5) * 10}deg) translateY(-6px)`;
      });
    });
    c.addEventListener("pointerleave", () => { cancelAnimationFrame(raf); c.style.transform = ""; });
  }

  function bindFilters() {
    let lang = "";
    const apply = () => {
      const q = $("#search").value.trim().toLowerCase();
      let n = 0;
      document.querySelectorAll(".card").forEach((c) => {
        const ok = (!lang || c.dataset.lang === lang) && (!q || c.dataset.name.includes(q));
        c.style.display = ok ? "" : "none"; if (ok) n++;
      });
      $("#status").textContent = n ? "" : "Nichts gefunden.";
    };
    $("#search").addEventListener("input", apply);
    $("#chips").addEventListener("click", (e) => {
      const b = e.target.closest(".chip"); if (!b) return;
      document.querySelectorAll(".chip").forEach((x) => x.classList.toggle("on", x === b));
      lang = b.dataset.l; apply();
    });
  }

  /* Funken im Hintergrund */
  function embers() {
    if (reduce) return;
    const cv = $("#embers"), ctx = cv.getContext("2d");
    let w, h, ps = [];
    const size = () => { const d = Math.min(devicePixelRatio || 1, 2); w = cv.width = innerWidth * d; h = cv.height = innerHeight * d; };
    size(); addEventListener("resize", size);
    const mk = (init) => ({ x: Math.random() * w, y: init ? Math.random() * h : h + 10, r: (Math.random() * 2 + .6) * (w / 1400 + .6), v: Math.random() * .5 + .25, s: Math.random() * Math.PI * 2, a: Math.random() * .6 + .2 });
    const n = Math.min(60, Math.round(innerWidth / 22));
    ps = Array.from({ length: n }, () => mk(true));
    let last = 0;
    (function loop(t) {
      if (!document.hidden && t - last > 16) {
        last = t; ctx.clearRect(0, 0, w, h);
        for (const p of ps) {
          p.y -= p.v * (h / 900); p.x += Math.sin(t / 1400 + p.s) * .4;
          if (p.y < -10) Object.assign(p, mk(false));
          const fade = Math.min(1, p.y / (h * .3)) * p.a;
          ctx.beginPath(); ctx.fillStyle = `rgba(255,${150 + p.s * 10 | 0},70,${fade})`; ctx.shadowColor = "rgba(255,140,60,.9)"; ctx.shadowBlur = 10;
          ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
        }
      }
      requestAnimationFrame(loop);
    })(0);
  }

  async function init() {
    embers();
    const grid = $("#grid");
    grid.innerHTML = '<div class="skeleton"></div>'.repeat(3);
    try {
      const cfg = await loadConfig();
      document.title = `${cfg.title} · Projekt-Hub`;
      $("#brandName").textContent = cfg.title; $("#heroTitle").textContent = cfg.title;
      $("#tagline").textContent = cfg.tagline || ""; $("#intro").textContent = cfg.intro || "";
      $("#ghLink").href = `https://github.com/${cfg.username}`;
      const { repos, t, stale } = await loadRepos(cfg.username);
      render(cfg, buildProjects(cfg, repos), { t, stale });
    } catch (e) {
      grid.innerHTML = "";
      $("#status").textContent = "Die Projekte konnten gerade nicht geladen werden. Bitte später erneut versuchen.";
      console.error(e);
    }
  }
  init();
})();
