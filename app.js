(() => {
  "use strict";

  const STORAGE_KEY = "foodRoulette.menus.v1";

  const DEFAULT_MENUS = [
    "김치찌개",
    "된장찌개",
    "순두부찌개",
    "부대찌개",
    "제육볶음",
    "불고기",
    "닭갈비",
    "비빔밥",
    "김밥",
    "라면",
    "냉면",
    "칼국수",
    "잔치국수",
    "우동",
    "돈까스",
    "치킨",
    "피자",
    "햄버거",
    "샌드위치",
    "샐러드",
    "초밥",
    "회덮밥",
    "짜장면",
    "짬뽕",
    "마라탕",
    "쌀국수",
    "카레",
    "떡볶이",
    "족발/보쌈",
    "삼겹살",
  ];

  const $ = (sel) => document.querySelector(sel);

  const canvas = $("#wheel");
  const ctx = canvas.getContext("2d");
  const spinBtn = $("#spinBtn");
  const resetAngleBtn = $("#resetAngleBtn");
  const resultText = $("#resultText");
  const addForm = $("#addForm");
  const newItemInput = $("#newItem");
  const menuList = $("#menuList");
  const countText = $("#countText");
  const restoreDefaultsBtn = $("#restoreDefaultsBtn");
  const hint = $("#hint");

  /** @type {string[]} */
  let menus = [];

  let devicePixelRatioSafe = Math.max(1, Math.min(2, window.devicePixelRatio || 1));

  // Wheel state
  let wheelAngle = 0; // radians, clockwise
  let isSpinning = false;
  let lastWinner = null;
  let lastWinnerIndex = null;
  let prefersReducedMotion = false;

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  function setHint(message) {
    hint.textContent = message || "";
  }

  function normalizeMenuName(raw) {
    const s = String(raw ?? "").trim().replace(/\s+/g, " ");
    if (!s) return null;
    if (s.length > 30) return s.slice(0, 30);
    return s;
  }

  function loadMenus() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return DEFAULT_MENUS.slice();
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return DEFAULT_MENUS.slice();
      const cleaned = parsed
        .map(normalizeMenuName)
        .filter(Boolean)
        .slice(0, 200);
      return cleaned.length >= 2 ? cleaned : DEFAULT_MENUS.slice();
    } catch {
      return DEFAULT_MENUS.slice();
    }
  }

  function saveMenus() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(menus));
    } catch {
      // ignore
    }
  }

  function resizeCanvasToDisplaySize() {
    const rect = canvas.getBoundingClientRect();
    const size = Math.max(240, Math.floor(Math.min(rect.width, rect.height)));
    const px = Math.floor(size * devicePixelRatioSafe);
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }
  }

  function hslColor(i, n) {
    const hue = (i * (360 / Math.max(1, n))) % 360;
    return `hsl(${hue} 85% 55%)`;
  }

  function wrapTextLines(text, maxWidth, maxLines) {
    const raw = String(text ?? "").trim();
    if (!raw) return [""];

    const limitLines = clamp(Number(maxLines) || 1, 1, 6);

    const fitByChars = (s) => {
      const chars = Array.from(String(s));
      let line = "";
      const out = [];
      for (const ch of chars) {
        const test = line + ch;
        if (line && ctx.measureText(test).width > maxWidth) {
          out.push(line);
          line = ch;
          if (out.length >= limitLines) break;
        } else {
          line = test;
        }
      }
      if (out.length < limitLines && line) out.push(line);
      return out.length ? out : [""];
    };

    const words = raw.split(/\s+/).filter(Boolean);
    if (words.length <= 1) return fitByChars(raw);

    const lines = [];
    let current = "";

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (!current || ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }

      lines.push(current);
      if (lines.length >= limitLines) return lines;

      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        const pieces = fitByChars(word);
        for (let i = 0; i < pieces.length - 1; i++) {
          lines.push(pieces[i]);
          if (lines.length >= limitLines) return lines;
        }
        current = pieces[pieces.length - 1] || "";
      }
    }

    if (lines.length < limitLines && current) lines.push(current);
    return lines.length ? lines : [""];
  }

  function drawWheel() {
    resizeCanvasToDisplaySize();
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(cx, cy) * 0.92;

    ctx.clearRect(0, 0, w, h);

    // Soft backdrop
    ctx.save();
    ctx.translate(cx, cy);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.02, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fill();
    ctx.restore();

    const n = menus.length;
    if (n < 2) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.font = `${Math.floor(r * 0.12)}px ui-sans-serif, system-ui`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("메뉴를 2개 이상 추가해주세요", 0, 0);
      ctx.restore();
      return;
    }

    const slice = (Math.PI * 2) / n;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(wheelAngle);

    for (let i = 0; i < n; i++) {
      const start = i * slice;
      const end = start + slice;

      // Sector
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, start, end);
      ctx.closePath();
      ctx.fillStyle = hslColor(i, n);
      ctx.fill();

      // Sector border
      ctx.strokeStyle = "rgba(0,0,0,0.22)";
      ctx.lineWidth = Math.max(1, Math.floor(r * 0.01));
      ctx.stroke();

      // Winner highlight
      if (lastWinnerIndex != null && i === lastWinnerIndex) {
        ctx.save();
        ctx.shadowColor = "rgba(96, 165, 250, 0.85)";
        ctx.shadowBlur = Math.max(6, Math.floor(r * 0.05));
        ctx.strokeStyle = "rgba(255,255,255,0.95)";
        ctx.lineWidth = Math.max(2, Math.floor(r * 0.02));
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, r, start, end);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      // Text
      const mid = start + slice / 2;
      ctx.save();
      ctx.rotate(mid);
      ctx.translate(r * 0.64, 0);
      ctx.rotate(Math.PI / 2);
      const baseSize = clamp(Math.floor(r * 0.10), 12, 28);
      ctx.font = `800 ${baseSize}px ui-sans-serif, system-ui, "Noto Sans KR", sans-serif`;
      ctx.fillStyle = "rgba(10, 15, 20, 0.92)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const maxWidth = r * 0.52;
      const lines = wrapTextLines(menus[i], maxWidth, 3);
      const lineHeight = baseSize * 1.05;
      const y0 = -((lines.length - 1) * lineHeight) / 2;
      for (let li = 0; li < lines.length; li++) {
        ctx.fillText(lines[li], 0, y0 + li * lineHeight);
      }
      ctx.restore();

    }

    // Hub circle
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.12, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.18)";
    ctx.lineWidth = Math.max(1, Math.floor(r * 0.01));
    ctx.stroke();

    ctx.restore();
  }

  function ellipsis(str, maxChars) {
    const s = String(str);
    if (s.length <= maxChars) return s;
    return `${s.slice(0, Math.max(0, maxChars - 1))}…`;
  }

  function setSpinningUI(spinning) {
    isSpinning = spinning;
    spinBtn.disabled = spinning || menus.length < 2;
    restoreDefaultsBtn.disabled = spinning;
    resetAngleBtn.disabled = spinning;
    newItemInput.disabled = spinning;
    menuList.querySelectorAll("button").forEach((b) => (b.disabled = spinning));
  }

  function normalizeAngleRad(a) {
    const tau = Math.PI * 2;
    return ((a % tau) + tau) % tau;
  }

  // Pointer is at 12 o'clock; with our drawing, at wheelAngle=0, slice 0 starts at angle 0 (3 o'clock).
  // We need the slice at global angle -90deg (top), so compute wheel-relative angle.
  function getIndexAtPointer() {
    const n = menus.length;
    if (n < 2) return 0;
    const slice = (Math.PI * 2) / n;
    const pointerGlobal = -Math.PI / 2;
    const rel = normalizeAngleRad(pointerGlobal - wheelAngle);
    const idx = Math.floor(rel / slice);
    return clamp(idx, 0, n - 1);
  }

  function spin() {
    if (isSpinning) return;
    if (menus.length < 2) {
      setHint("메뉴를 2개 이상으로 만들어주세요.");
      return;
    }
    setHint("");
    setSpinningUI(true);

    const n = menus.length;
    const slice = (Math.PI * 2) / n;
    const targetIndex = Math.floor(Math.random() * n);

    // We want targetIndex to land under pointer.
    // Solve for final angle:
    // idxAtPointer = floor( (pointer - angle) mod tau / slice ) == targetIndex
    // Choose angle so that rel is in [targetIndex*slice, (targetIndex+1)*slice)
    const pointerGlobal = -Math.PI / 2;
    const inSliceOffset = (Math.random() * 0.72 + 0.14) * slice; // avoid edges
    const desiredRel = targetIndex * slice + inSliceOffset;
    const desiredAngle = pointerGlobal - desiredRel;

    const current = wheelAngle;
    const tau = Math.PI * 2;
    const currentNorm = normalizeAngleRad(current);
    const desiredNorm = normalizeAngleRad(desiredAngle);
    let delta = desiredNorm - currentNorm;
    delta = ((delta % tau) + tau) % tau;

    const extraTurns = prefersReducedMotion ? 1 : 5 + Math.floor(Math.random() * 3); // 5-7 turns
    const totalDelta = delta + extraTurns * tau;

    const durationMs = prefersReducedMotion ? 700 : 2600 + Math.floor(Math.random() * 600);
    const start = performance.now();

    const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

    function frame(now) {
      const t = clamp((now - start) / durationMs, 0, 1);
      const eased = easeOutCubic(t);
      wheelAngle = current + totalDelta * eased;
      drawWheel();

      if (t < 1) {
        requestAnimationFrame(frame);
        return;
      }

      // Snap winner calculation
      const idx = getIndexAtPointer();
      lastWinner = menus[idx] ?? null;
      lastWinnerIndex = lastWinner ? idx : null;
      resultText.textContent = lastWinner ? `오늘은 ${lastWinner} 어때요?` : "결과를 계산하지 못했어요.";
      drawWheel();
      setSpinningUI(false);
    }

    requestAnimationFrame(frame);
  }

  function renderMenuList() {
    menuList.innerHTML = "";
    menus.forEach((name, idx) => {
      const li = document.createElement("li");
      li.className = "menuItem";

      const span = document.createElement("span");
      span.className = "menuName";
      span.textContent = name;

      const del = document.createElement("button");
      del.type = "button";
      del.className = "iconBtn";
      del.setAttribute("aria-label", `${name} 삭제`);
      del.textContent = "삭제";
      del.addEventListener("click", () => {
        if (isSpinning) return;
        menus.splice(idx, 1);
        menus = dedupeAndClean(menus);
        saveMenus();
        syncUI();
      });

      li.appendChild(span);
      li.appendChild(del);
      menuList.appendChild(li);
    });
  }

  function dedupeAndClean(list) {
    const out = [];
    const seen = new Set();
    for (const raw of list) {
      const n = normalizeMenuName(raw);
      if (!n) continue;
      const key = n.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(n);
      if (out.length >= 200) break;
    }
    return out;
  }

  function syncUI() {
    countText.textContent = String(menus.length);
    if (lastWinner) {
      const key = String(lastWinner).toLowerCase();
      const idx = menus.findIndex((m) => String(m).toLowerCase() === key);
      lastWinnerIndex = idx >= 0 ? idx : null;
    } else {
      lastWinnerIndex = null;
    }
    renderMenuList();
    spinBtn.disabled = isSpinning || menus.length < 2;
    drawWheel();
  }

  function restoreDefaults() {
    if (isSpinning) return;
    menus = DEFAULT_MENUS.slice();
    saveMenus();
    wheelAngle = 0;
    lastWinner = null;
    lastWinnerIndex = null;
    resultText.textContent = "아직 안 돌렸어요.";
    setHint("기본 메뉴로 복원했어요.");
    syncUI();
  }

  function resetAngle() {
    if (isSpinning) return;
    wheelAngle = 0;
    setHint("각도를 초기화했어요.");
    drawWheel();
  }

  function init() {
    menus = dedupeAndClean(loadMenus());
    countText.textContent = String(menus.length);

    spinBtn.addEventListener("click", spin);
    restoreDefaultsBtn.addEventListener("click", restoreDefaults);
    resetAngleBtn.addEventListener("click", resetAngle);

    addForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (isSpinning) return;
      const name = normalizeMenuName(newItemInput.value);
      if (!name) return;
      const before = menus.length;
      menus = dedupeAndClean([name, ...menus]);
      if (menus.length === before) {
        setHint("이미 있는 메뉴예요.");
        newItemInput.select();
        return;
      }
      saveMenus();
      newItemInput.value = "";
      setHint("추가했어요.");
      syncUI();
      newItemInput.focus();
    });

    // Keyboard shortcuts (avoid stealing input focus)
    document.addEventListener("keydown", (e) => {
      if (isSpinning) return;
      const tag = (e.target && e.target.tagName) || "";
      const isTypingTarget = tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable;
      if (isTypingTarget) return;

      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        spin();
        return;
      }
      if (e.key === "r" || e.key === "R") {
        resetAngle();
        return;
      }
    });

    const ro = new ResizeObserver(() => drawWheel());
    ro.observe(canvas);
    window.addEventListener("resize", () => {
      devicePixelRatioSafe = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      drawWheel();
    });

    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (media) {
      prefersReducedMotion = !!media.matches;
      media.addEventListener?.("change", (ev) => {
        prefersReducedMotion = !!ev.matches;
      });
    }

    syncUI();
  }

  init();
})();

