(() => {
  const prefersReduced =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersReduced) return;

  const docEl = document.documentElement;
  docEl.classList.add("ms-motion-ready");

  // 1. Top reading progress hairline
  const progressBar = document.createElement("div");
  progressBar.id = "ms-scroll-progress";
  progressBar.setAttribute("aria-hidden", "true");
  document.body.appendChild(progressBar);

  // 2. Subtle ambient scroll orb layer
  const ambientLayer = document.createElement("div");
  ambientLayer.className = "ms-ambient-orbs";
  ambientLayer.setAttribute("aria-hidden", "true");
  ambientLayer.innerHTML = '<i class="ms-orb a"></i><i class="ms-orb b"></i>';
  document.body.prepend(ambientLayer);

  const header = document.querySelector("header");
  const heroComposite = document.querySelector(".hero-composite");
  const phoneFrame = document.querySelector(".phone-frame");
  const orbA = ambientLayer.querySelector(".ms-orb.a");
  const orbB = ambientLayer.querySelector(".ms-orb.b");

  // 3. Staggered Hero entrance
  const heroTargets = document.querySelectorAll(
    ".hero > .hero-badge, .hero > h1, .hero > .lead, .hero > .cta-row, .hero > .install-note, .hero > .stat-strip, .mk-hero > *, .doc-hero > *"
  );
  heroTargets.forEach((el, idx) => {
    el.classList.add("ms-hero-in");
    el.style.setProperty("--ms-delay", `${Math.min(idx * 65, 360)}ms`);
  });

  // 4. Scroll-reveal choreography with sibling stagger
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
    el.style.setProperty("--ms-delay", `${Math.min(idx * 65, 280)}ms`);

    const rect = el.getBoundingClientRect();
    if (rect.top < vh * 0.94) {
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
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 }
    );
    revealEls.forEach((el) => {
      if (!el.classList.contains("is-in")) io.observe(el);
    });
  } else {
    revealEls.forEach((el) => el.classList.add("is-in"));
  }

  // Safety net: ensure nothing stays hidden after fast programmatic jumps
  window.setTimeout(() => {
    const curVh = window.innerHeight || 800;
    revealEls.forEach((el) => {
      if (!el.classList.contains("is-in") && el.getBoundingClientRect().top < curVh * 1.15) {
        el.classList.add("is-in");
      }
    });
  }, 600);

  // 5. Cursor spotlight halo on interactive cards (Linear / Vercel style)
  const spotlightSelector = [
    ".bento-card",
    ".iso-card",
    ".sponsor-slot",
    ".community-card",
    ".relay-point",
    ".relay-mode-card",
    ".mk-card",
    ".mk-stat",
    ".mk-early-card",
    ".mk-chart-card",
  ].join(",");

  document.querySelectorAll(spotlightSelector).forEach((card) => {
    card.classList.add("ms-spotlight");
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  });

  // 6. Active-section Scroll Spy for top nav
  const navAnchors = Array.from(document.querySelectorAll('.nav-links a[href^="#"]'));
  const spyTargets = navAnchors
    .map((a) => {
      const id = (a.getAttribute("href") || "").slice(1);
      const sec = id ? document.getElementById(id) : null;
      return sec ? { a, sec } : null;
    })
    .filter(Boolean);

  // 7. Scroll-driven 60fps RAF loop (progress bar, header elevation, 3D Hero unfold, phone parallax, ambient orbs)
  let rafPending = false;
  const updateScroll = () => {
    rafPending = false;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const pct = Math.min(1, Math.max(0, scrollY / maxScroll));

    progressBar.style.transform = `scaleX(${pct.toFixed(4)})`;

    if (header) {
      header.classList.toggle("is-scrolled", scrollY > 14);
    }

    // Hero 3D showcase gently unfolds from 6deg tilt to 0deg flat as user scrolls down
    if (heroComposite) {
      const rect = heroComposite.getBoundingClientRect();
      const winH = window.innerHeight || 800;
      const enterProgress = Math.min(1, Math.max(0, (winH * 0.92 - rect.top) / (winH * 0.62)));
      const tilt = (1 - enterProgress) * 5.5;
      const scale = 0.978 + enterProgress * 0.022;
      const liftY = (1 - enterProgress) * 14;
      heroComposite.style.transform = `perspective(1400px) rotateX(${tilt.toFixed(2)}deg) translateY(${liftY.toFixed(1)}px) scale(${scale.toFixed(4)})`;
    }

    // Subtle floating parallax on the iPhone Relay showcase frame
    if (phoneFrame) {
      const rect = phoneFrame.getBoundingClientRect();
      const winH = window.innerHeight || 800;
      if (rect.bottom > -80 && rect.top < winH + 80) {
        const centerOffset = (rect.top + rect.height * 0.5 - winH * 0.5) / winH;
        const shiftY = Math.max(-22, Math.min(22, centerOffset * 28));
        phoneFrame.style.transform = `translate3d(0, ${shiftY.toFixed(1)}px, 0)`;
      }
    }

    // Gentle parallax drift on ambient background glow orbs
    if (orbA) orbA.style.transform = `translate3d(${(pct * 46).toFixed(1)}px, ${(scrollY * 0.06).toFixed(1)}px, 0)`;
    if (orbB) orbB.style.transform = `translate3d(${(-pct * 52).toFixed(1)}px, ${(-scrollY * 0.04).toFixed(1)}px, 0)`;

    // Nav Scroll Spy
    if (spyTargets.length) {
      let activeItem = null;
      const probeY = 140;
      for (const item of spyTargets) {
        if (item.sec.getBoundingClientRect().top <= probeY) {
          activeItem = item;
        }
      }
      navAnchors.forEach((a) => a.classList.remove("is-active"));
      if (activeItem) activeItem.a.classList.add("is-active");
    }
  };

  const scheduleUpdate = () => {
    if (!rafPending) {
      rafPending = true;
      window.requestAnimationFrame(updateScroll);
    }
  };

  window.addEventListener("scroll", scheduleUpdate, { passive: true });
  window.addEventListener("resize", scheduleUpdate, { passive: true });
  scheduleUpdate();
})();
