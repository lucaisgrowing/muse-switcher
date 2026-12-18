(() => {
  const prefersReduced =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersReduced) return;

  document.documentElement.classList.add("ms-motion-ready");

  // 1. Lightweight GPU top reading progress bar (zero DOM layout reads inside scroll!)
  const progressBar = document.createElement("div");
  progressBar.id = "ms-scroll-progress";
  progressBar.setAttribute("aria-hidden", "true");
  document.body.appendChild(progressBar);

  const header = document.querySelector("header");
  let cachedMaxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);

  const recomputeScrollHeight = () => {
    cachedMaxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  };

  // 2. One-shot IntersectionObserver staggered reveals (0 CPU work during scroll!)
  const revealSelector = [
    ".sec-head",
    ".iso-board",
    ".iso-card",
    ".relay-point",
    ".relay-mode-card",
    ".bento-card",
    ".table-wrap",
    ".geo-box",
    ".faq-list details",
    ".community-card",
    ".sponsors-panel",
    ".sponsor-slot",
    ".bottom-cta",
    ".mk-sec-head",
    ".mk-stat",
    ".mk-chart-card",
    ".mk-early-card",
    ".mk-card",
    ".mk-cta-box",
    ".doc-sec",
  ].join(",");

  const revealEls = Array.from(document.querySelectorAll(revealSelector));
  const parentCounters = new WeakMap();
  const vh = window.innerHeight || 800;

  revealEls.forEach((el) => {
    const parent = el.parentElement;
    const idx = parent ? parentCounters.get(parent) || 0 : 0;
    if (parent) parentCounters.set(parent, idx + 1);
    el.classList.add("ms-reveal");
    el.style.setProperty("--ms-delay", `${Math.min(idx * 55, 220)}ms`);
    if (el.getBoundingClientRect().top < vh * 0.95) {
      el.classList.add("is-in");
    }
  });

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.04 }
    );
    revealEls.forEach((el) => {
      if (!el.classList.contains("is-in")) io.observe(el);
    });
  } else {
    revealEls.forEach((el) => el.classList.add("is-in"));
  }

  // 3. IntersectionObserver Scroll Spy for top nav (zero getBoundingClientRect in scroll!)
  const navAnchors = Array.from(document.querySelectorAll('.nav-links a[href^="#"]'));
  if ("IntersectionObserver" in window && navAnchors.length) {
    const linkById = new Map();
    const sections = [];
    navAnchors.forEach((a) => {
      const id = (a.getAttribute("href") || "").slice(1);
      const sec = id ? document.getElementById(id) : null;
      if (sec) {
        linkById.set(id, a);
        sections.push(sec);
      }
    });
    if (sections.length) {
      const spyIo = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              navAnchors.forEach((a) => a.classList.remove("is-active"));
              linkById.get(entry.target.id)?.classList.add("is-active");
            }
          }
        },
        { rootMargin: "-20% 0px -65% 0px", threshold: 0 }
      );
      sections.forEach((s) => spyIo.observe(s));
    }
  }

  // 4. Cursor spotlight halo (only active while hovering a card)
  const spotlightSelector = [
    ".bento-card",
    ".iso-card",
    ".sponsor-slot",
    ".community-card",
    ".mk-card",
    ".mk-stat",
    ".mk-early-card",
  ].join(",");

  document.querySelectorAll(spotlightSelector).forEach((card) => {
    card.classList.add("ms-spotlight");
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    }, { passive: true });
  });

  // 5. Ultra-cheap scroll listener: pure arithmetic only, zero layout reads
  let rafPending = false;
  const updateScroll = () => {
    rafPending = false;
    const y = window.scrollY || window.pageYOffset || 0;
    const pct = Math.min(1, Math.max(0, y / cachedMaxScroll));
    progressBar.style.transform = `scaleX(${pct.toFixed(4)})`;
    if (header) header.classList.toggle("is-scrolled", y > 14);
  };

  window.addEventListener("scroll", () => {
    if (!rafPending) {
      rafPending = true;
      window.requestAnimationFrame(updateScroll);
    }
  }, { passive: true });

  window.addEventListener("resize", () => {
    recomputeScrollHeight();
    updateScroll();
  }, { passive: true });

  window.addEventListener("load", () => {
    recomputeScrollHeight();
    updateScroll();
  });

  updateScroll();

  // 6. Live X (@0xm0reyu) follower count with 10-min session cache & graceful fallback
  const xNodes = document.querySelectorAll("[data-x-followers]");
  if (xNodes.length) {
    const applyFollowers = (count) => {
      if (typeof count !== "number" || !Number.isFinite(count) || count < 100) return;
      const text = count.toLocaleString();
      xNodes.forEach((el) => { el.textContent = text; });
    };
    let cached = null;
    try {
      const raw = sessionStorage.getItem("ms_x_followers_v1");
      if (raw) {
        const obj = JSON.parse(raw);
        if (obj && typeof obj.count === "number" && Date.now() - obj.ts < 600000) {
          cached = obj.count;
        }
      }
    } catch (_) {}
    if (cached !== null) {
      applyFollowers(cached);
    } else {
      fetch("https://api.fxtwitter.com/0xm0reyu/status/2131949385176990110")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          const n = d && d.tweet && d.tweet.author && d.tweet.author.followers;
          if (typeof n === "number" && n > 100) {
            applyFollowers(n);
            try { sessionStorage.setItem("ms_x_followers_v1", JSON.stringify({ count: n, ts: Date.now() })); } catch (_) {}
          }
        })
        .catch(() => {});
    }
  }
})();
