"use strict";
(() => {
  // src-inject/src/spotify_artwork.ts
  function upgradeSpotifyArtworkUrl(raw) {
    const url = raw.trim().startsWith("//") ? `https:${raw.trim()}` : raw.trim();
    if (!url || url.startsWith("data:") || !url.includes("i.scdn.co/image/")) return url;
    const match = url.match(/^((?:https?:)?\/\/i\.scdn\.co\/image\/[0-9a-f]{8})([0-9a-f]{8})([0-9a-f]{20,})(\?.*)?$/i);
    if (!match) return url;
    return `${match[1]}0000b273${match[3]}${match[4] || ""}`;
  }
  function spotifyArtworkScore(url) {
    const match = url.match(/i\.scdn\.co\/image\/[0-9a-f]{8}([0-9a-f]{8})/i);
    if (!match) return 300;
    const size = match[1].toLowerCase();
    if (size === "0000b273" || size === "000082c1" || size === "0000e5eb") return 640;
    if (size === "00001e02") return 300;
    if (size === "00004851") return 64;
    return 300;
  }
  function bestSrcsetCandidate(srcset) {
    let best = null;
    for (const part of srcset.split(",")) {
      const chunks = part.trim().split(/\s+/);
      const candidate = chunks[0] || "";
      if (!candidate || candidate.startsWith("data:")) continue;
      const descriptor = (chunks[1] || "").toLowerCase();
      const numeric = parseFloat(descriptor) || 0;
      const score = descriptor.endsWith("x") ? numeric * 300 : descriptor.endsWith("w") ? numeric : 0;
      if (!best || score > best.score) best = { url: candidate, score };
    }
    return best;
  }
  function chooseSpotifyArtworkUrl(directRaw, srcset) {
    const direct = directRaw.trim();
    const candidates = [];
    if (direct && !direct.startsWith("data:image/gif")) {
      candidates.push({ url: direct, score: spotifyArtworkScore(direct) });
    }
    const bestSrcset = bestSrcsetCandidate(srcset);
    if (bestSrcset) {
      candidates.push({
        url: bestSrcset.url,
        score: Math.max(bestSrcset.score, spotifyArtworkScore(bestSrcset.url))
      });
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0].url;
  }

  // src-inject/src/spotify_bridge.ts
  function dedupeArtistText(raw) {
    const cleaned = raw.replace(/\s+/g, " ").trim();
    if (!cleaned) return "";
    if (cleaned.length >= 4 && cleaned.length % 2 === 0) {
      const mid = cleaned.length / 2;
      const left = cleaned.slice(0, mid).trim();
      const right = cleaned.slice(mid).trim();
      if (left && left.toLowerCase() === right.toLowerCase()) {
        return left;
      }
    }
    const parts = cleaned.split(/\s*,\s*/).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const seen = /* @__PURE__ */ new Set();
      const unique = [];
      for (const part of parts) {
        const k = part.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        unique.push(part);
      }
      if (unique.length < parts.length) {
        return unique.join(", ");
      }
    }
    return cleaned;
  }
  function collectArtistNames(nodes) {
    const seen = /* @__PURE__ */ new Set();
    const names = [];
    for (const node of nodes) {
      const text = (node.textContent || "").replace(/^[\s,•·]+|[\s,•·]+$/g, "").replace(/\s+/g, " ").trim();
      if (!text || /^[,•·]+$/.test(text)) continue;
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(text);
    }
    return dedupeArtistText(names.join(", "));
  }
  function spInvoke(cmd, args) {
    const tauri = window.__TAURI_INTERNALS__;
    if (tauri?.invoke) {
      return tauri.invoke(cmd, args || {}).catch(() => null);
    }
    return Promise.resolve(null);
  }
  function setReactInputValue(el, value) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc?.set) {
      desc.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function isEditableTarget(el) {
    if (!el) return false;
    if (el.tagName === "TEXTAREA") return true;
    if (el.tagName === "INPUT") {
      const t = (el.type || "text").toLowerCase();
      return ["text", "search", "email", "password", "url", "tel", "number"].includes(t);
    }
    return el.getAttribute("role") === "searchbox" || el.isContentEditable;
  }
  function escapeSpHtml(v) {
    return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function initSpotifyBridge() {
    let classicUi = false;
    let lastSig = "";
    let debounceTimer = null;
    let activeView = "home";
    let desiredView = "home";
    let lastViewCmdAt = 0;
    let lastSeenPath = window.location.pathname || "/";
    let firstReadySent = false;
    const bootStartedAt = Date.now();
    let searchQuery = "";
    const collectionTargetMap = /* @__PURE__ */ new Map();
    const trackRowMap = /* @__PURE__ */ new Map();
    const hrefCoverMap = /* @__PURE__ */ new Map();
    const coverDataCache = /* @__PURE__ */ new Map();
    const coverFetchPending = /* @__PURE__ */ new Set();
    const coverQueue = [];
    let activeCoverWorkers = 0;
    const pumpCoverQueue = () => {
      while (activeCoverWorkers < 6 && coverQueue.length > 0) {
        const url = coverQueue.shift();
        activeCoverWorkers += 1;
        void (async () => {
          try {
            const resp = await fetch(url);
            if (!resp.ok) return;
            const blob = await resp.blob();
            const bmp = await createImageBitmap(blob);
            const size = 512;
            const canvas = document.createElement("canvas");
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = "high";
              const crop = Math.min(bmp.width, bmp.height) || 1;
              const sx = Math.max(0, (bmp.width - crop) / 2);
              const sy = Math.max(0, (bmp.height - crop) / 2);
              ctx.drawImage(bmp, sx, sy, crop, crop, 0, 0, size, size);
              const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
              bmp.close();
              if (coverDataCache.size >= 96) {
                const oldest = coverDataCache.keys().next().value;
                if (oldest) coverDataCache.delete(oldest);
              }
              coverDataCache.set(url, dataUrl);
              schedulePush();
            } else {
              bmp.close();
            }
          } catch {
          } finally {
            coverFetchPending.delete(url);
            activeCoverWorkers -= 1;
            pumpCoverQueue();
          }
        })();
      }
    };
    const resolveCoverUrl = (url) => {
      if (!url) return null;
      const upgraded = upgradeSpotifyArtworkUrl(url);
      if (upgraded.startsWith("data:") || upgraded.includes("://i.scdn.co/")) return upgraded;
      const cached = coverDataCache.get(upgraded);
      if (cached) return cached;
      if (!coverFetchPending.has(upgraded)) {
        coverFetchPending.add(upgraded);
        coverQueue.push(upgraded);
        pumpCoverQueue();
      }
      return null;
    };
    const extractImgUrl = (img) => {
      if (!img) return null;
      const direct = (img.currentSrc || img.getAttribute("src") || img.src || "").trim();
      return chooseSpotifyArtworkUrl(direct, img.getAttribute("srcset") || "");
    };
    const normalizeHref = (raw) => {
      const val = (raw || "").trim();
      if (!val) return "";
      return val.startsWith("https://open.spotify.com") ? val.replace("https://open.spotify.com", "") : val;
    };
    const bar = document.createElement("div");
    bar.id = "cc-spotify-classic-bar";
    bar.className = "hidden";
    bar.innerHTML = `
    <div class="cc-sp-mac">
      <button type="button" class="cc-sp-dot is-close" id="cc-sp-unload" title="Unload Spotify (Save RAM)">\xD7</button>
      <button type="button" class="cc-sp-dot is-hide" id="cc-sp-hide" title="Return to CouchCord">\u2212</button>
    </div>
    <button type="button" class="cc-sp-back" id="cc-sp-back">Back to CouchCord</button>
    <button type="button" class="cc-sp-kbd-btn" id="cc-sp-osk-btn" title="Open Controller Keyboard (\u25A1)">\u2328 Keyboard</button>
  `;
    document.body.appendChild(bar);
    const hintsBar = document.createElement("div");
    hintsBar.id = "cc-spotify-classic-hints";
    hintsBar.className = "hidden";
    hintsBar.innerHTML = `
    <span><b>D-Pad / Stick</b> Navigate</span>
    <span><b>\u2715</b> Select / Type</span>
    <span><b>\u25A1</b> Keyboard</span>
    <span><b>\u25CB</b> Back</span>
    <span><b>R-Stick</b> Scroll</span>
    <span><b>OPTIONS</b> Console HUD</span>
  `;
    document.body.appendChild(hintsBar);
    const oskRoot = document.createElement("div");
    oskRoot.id = "cc-sp-osk";
    oskRoot.className = "hidden";
    document.body.appendChild(oskRoot);
    let oskOpen = false;
    let oskTarget = null;
    let oskValue = "";
    let oskShift = false;
    let focusedEl = null;
    const returnToConsole = () => {
      classicUi = false;
      closeOsk();
      void spInvoke("spotify_hide_to_background");
    };
    bar.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      const target = e.target;
      if (target?.closest('button, a, input, [role="button"]')) return;
      e.preventDefault();
      void spInvoke("start_window_drag");
    });
    bar.querySelector("#cc-sp-unload")?.addEventListener("click", () => {
      closeOsk();
      void spInvoke("spotify_unload");
    });
    bar.querySelector("#cc-sp-hide")?.addEventListener("click", returnToConsole);
    bar.querySelector("#cc-sp-back")?.addEventListener("click", returnToConsole);
    bar.querySelector("#cc-sp-osk-btn")?.addEventListener("click", () => {
      openOskForBestInput();
    });
    function getTargetValue(el) {
      if (!el) return "";
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value || "";
      return el.textContent || "";
    }
    function applyTargetValue(el, val) {
      if (!el) return;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
        el.focus();
        setReactInputValue(el, val);
      } else if (el.isContentEditable) {
        el.focus();
        el.textContent = val;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
    function submitTargetInput(el) {
      if (!el) return;
      el.focus();
      el.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true })
      );
      el.dispatchEvent(
        new KeyboardEvent("keypress", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true })
      );
      el.dispatchEvent(
        new KeyboardEvent("keyup", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true })
      );
      const form = el.closest("form");
      if (form) {
        const submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
        if (submitBtn) submitBtn.click();
      }
    }
    const OSK_ROWS = [
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "@", "."],
      ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "-", "_"],
      ["a", "s", "d", "f", "g", "h", "j", "k", "l", "/", ":", "?"],
      ["SHIFT", "z", "x", "c", "v", "b", "n", "m", ",", "BACK"],
      ["CLEAR", "SPACE", "DONE", "CLOSE"]
    ];
    function renderOsk() {
      if (!oskOpen) {
        oskRoot.classList.add("hidden");
        oskRoot.innerHTML = "";
        return;
      }
      const isPassword = oskTarget instanceof HTMLInputElement && oskTarget.type === "password";
      const displayVal = isPassword ? "\u2022".repeat(oskValue.length) : oskValue;
      const label = (oskTarget?.getAttribute("placeholder") || oskTarget?.getAttribute("aria-label") || "Spotify Text Input") + "";
      oskRoot.classList.remove("hidden");
      oskRoot.innerHTML = `
      <div class="cc-sp-osk-panel">
        <div class="cc-sp-osk-head">
          <span class="cc-sp-osk-label">${escapeSpHtml(label)}</span>
          <div class="cc-sp-osk-preview">${escapeSpHtml(displayVal || "Type with D-Pad + \u2715...")}</div>
        </div>
        <div class="cc-sp-osk-grid">
          ${OSK_ROWS.map(
        (row, rIdx) => `
            <div class="cc-sp-osk-row">
              ${row.map((k, cIdx) => {
          const shown = k.length === 1 ? oskShift ? k.toUpperCase() : k : k === "SHIFT" ? oskShift ? "CAPS ON" : "Shift" : k === "BACK" ? "\u232B Back" : k === "SPACE" ? "Space" : k === "CLEAR" ? "Clear" : k === "DONE" ? "\u2713 Enter / Go" : "Close";
          const cls = k === "SPACE" ? "cc-sp-osk-key is-space" : k === "DONE" ? "cc-sp-osk-key is-action is-send" : k.length > 1 ? "cc-sp-osk-key is-action" : "cc-sp-osk-key";
          return `<button type="button" class="${cls}" data-sp-osk-key="${escapeSpHtml(k)}" data-sp-osk-pos="${rIdx}-${cIdx}">${escapeSpHtml(shown)}</button>`;
        }).join("")}
            </div>
          `
      ).join("")}
        </div>
      </div>
    `;
      oskRoot.querySelectorAll("[data-sp-osk-key]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const key = btn.getAttribute("data-sp-osk-key") || "";
          handleOskKey(key);
        });
      });
      const firstKey = oskRoot.querySelector('[data-sp-osk-pos="1-0"]') || oskRoot.querySelector("[data-sp-osk-key]");
      if (firstKey) setFocusedElement(firstKey, false);
    }
    function handleOskKey(key) {
      if (key === "CLOSE") {
        closeOsk();
        return;
      }
      if (key === "DONE") {
        applyTargetValue(oskTarget, oskValue);
        submitTargetInput(oskTarget);
        closeOsk();
        window.setTimeout(() => pushState(true), 450);
        return;
      }
      if (key === "SHIFT") {
        const pos = focusedEl?.getAttribute("data-sp-osk-pos");
        oskShift = !oskShift;
        renderOsk();
        if (pos) {
          const restored = oskRoot.querySelector(`[data-sp-osk-pos="${pos}"]`);
          if (restored) setFocusedElement(restored, false);
        }
        return;
      }
      if (key === "BACK") {
        oskValue = oskValue.slice(0, -1);
      } else if (key === "CLEAR") {
        oskValue = "";
      } else if (key === "SPACE") {
        oskValue += " ";
      } else {
        oskValue += oskShift ? key.toUpperCase() : key;
      }
      applyTargetValue(oskTarget, oskValue);
      const preview = oskRoot.querySelector(".cc-sp-osk-preview");
      if (preview) {
        const isPassword = oskTarget instanceof HTMLInputElement && oskTarget.type === "password";
        preview.textContent = (isPassword ? "\u2022".repeat(oskValue.length) : oskValue) || "Type with D-Pad + \u2715...";
      }
    }
    function openOsk(target) {
      oskTarget = target;
      oskValue = getTargetValue(target);
      oskOpen = true;
      renderOsk();
    }
    function closeOsk() {
      if (!oskOpen) return;
      oskOpen = false;
      const prevTarget = oskTarget;
      oskTarget = null;
      renderOsk();
      if (prevTarget && document.body.contains(prevTarget)) {
        setFocusedElement(prevTarget, false);
      }
    }
    function openOskForBestInput() {
      if (isEditableTarget(focusedEl)) {
        if (focusedEl) openOsk(focusedEl);
        return;
      }
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (isEditableTarget(active)) {
        if (active) openOsk(active);
        return;
      }
      const candidate = document.querySelector(
        '[data-testid="search-input"], input[type="search"], input[type="email"], input[type="text"], input[type="password"], textarea, [role="searchbox"]'
      );
      if (candidate) {
        openOsk(candidate);
      } else {
        const searchLink = document.querySelector('a[href="/search"], button[aria-label*="Search" i]');
        if (searchLink) {
          searchLink.click();
          window.setTimeout(() => {
            const inp = document.querySelector('[data-testid="search-input"], input[type="search"]');
            if (inp) openOsk(inp);
          }, 450);
        }
      }
    }
    function setFocusedElement(el, scroll = true) {
      if (focusedEl && focusedEl !== el) {
        focusedEl.classList.remove("cc-sp-focused");
      }
      focusedEl = el;
      if (!el) return;
      el.classList.add("cc-sp-focused");
      if (scroll) {
        el.scrollIntoView({ behavior: "auto", block: "nearest", inline: "nearest" });
      }
    }
    function getNavFocusables() {
      if (oskOpen) {
        return Array.from(oskRoot.querySelectorAll("[data-sp-osk-key]"));
      }
      const raw = Array.from(
        document.querySelectorAll(
          '#cc-spotify-classic-bar button, input:not([type="hidden"]), textarea, [role="searchbox"], [contenteditable="true"], [data-testid="tracklist-row"], a[href], button:not([disabled]), [role="button"]:not([aria-disabled="true"]), [role="tab"], [role="listitem"]'
        )
      );
      const out = [];
      const seen = /* @__PURE__ */ new Set();
      for (const el of raw) {
        if (seen.has(el)) continue;
        if (el.closest(".hidden") || el.closest("#cc-sp-osk")) continue;
        if (el.disabled || el.getAttribute("aria-disabled") === "true") continue;
        const parentTrack = el.closest('[data-testid="tracklist-row"]');
        if (parentTrack && parentTrack !== el) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 8 || r.height < 8) continue;
        if (r.bottom < -250 || r.top > window.innerHeight + 450) continue;
        seen.add(el);
        out.push(el);
      }
      return out;
    }
    function moveSpFocus(dir) {
      const pool = getNavFocusables();
      if (pool.length === 0) return;
      if (!focusedEl || !document.body.contains(focusedEl) || !pool.includes(focusedEl)) {
        setFocusedElement(pool[0]);
        return;
      }
      const cr = focusedEl.getBoundingClientRect();
      const cx = cr.left + cr.width / 2;
      const cy = cr.top + cr.height / 2;
      let best = null;
      let bestScore = Infinity;
      for (const cand of pool) {
        if (cand === focusedEl) continue;
        const r = cand.getBoundingClientRect();
        const ex = r.left + r.width / 2;
        const ey = r.top + r.height / 2;
        const dx = ex - cx;
        const dy = ey - cy;
        if (dir === "up" && dy >= -4) continue;
        if (dir === "down" && dy <= 4) continue;
        if (dir === "left" && dx >= -4) continue;
        if (dir === "right" && dx <= 4) continue;
        const primary = dir === "up" || dir === "down" ? Math.abs(dy) : Math.abs(dx);
        const secondary = dir === "up" || dir === "down" ? Math.abs(dx) : Math.abs(dy);
        const score = primary + secondary * 2.4;
        if (score < bestScore) {
          bestScore = score;
          best = cand;
        }
      }
      if (best) {
        setFocusedElement(best, true);
      }
    }
    function activateFocused() {
      if (oskOpen) {
        if (focusedEl && focusedEl.hasAttribute("data-sp-osk-key")) {
          focusedEl.click();
        }
        return;
      }
      const pool = getNavFocusables();
      if (!focusedEl || !document.body.contains(focusedEl)) {
        if (pool.length > 0) setFocusedElement(pool[0]);
        return;
      }
      if (isEditableTarget(focusedEl)) {
        openOsk(focusedEl);
        return;
      }
      if (focusedEl.getAttribute("data-testid") === "tracklist-row") {
        const playBtn = focusedEl.querySelector(
          '[data-testid="tracklist-row-play-button"], button[aria-label*="Play " i]'
        );
        if (playBtn) playBtn.click();
        else {
          focusedEl.click();
          focusedEl.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
        }
        return;
      }
      focusedEl.click();
    }
    function scrollMainArea(deltaY) {
      const mainEl = document.querySelector('main [data-overlayscrollbars-viewport], main, [role="main"]') || document.scrollingElement;
      if (mainEl && typeof mainEl.scrollBy === "function") {
        mainEl.scrollBy({ top: deltaY, behavior: "auto" });
      } else {
        window.scrollBy(0, deltaY);
      }
    }
    window.addEventListener(
      "keydown",
      (e) => {
        if (!(classicUi || lastNeedsLogin)) return;
        if (e.key === "ArrowUp") {
          e.preventDefault();
          moveSpFocus("up");
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          moveSpFocus("down");
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          moveSpFocus("left");
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          moveSpFocus("right");
        } else if (e.key === "Enter" && (oskOpen || focusedEl)) {
          e.preventDefault();
          activateFocused();
        } else if (e.key === "Escape") {
          e.preventDefault();
          if (oskOpen) closeOsk();
          else returnToConsole();
        } else if (e.key === "F5") {
          e.preventDefault();
          if (!oskOpen) openOskForBestInput();
        } else if (e.key === "F6" || e.key === "F9" || e.key === "F10") {
          e.preventDefault();
          returnToConsole();
        } else if (e.key === "PageUp") {
          e.preventDefault();
          scrollMainArea(-280);
        } else if (e.key === "PageDown") {
          e.preventDefault();
          scrollMainArea(280);
        }
      },
      true
    );
    let prevPadButtons = [];
    let lastMoveTs = 0;
    function pollClassicGamepad() {
      if ((classicUi || lastNeedsLogin) && document.hasFocus() && navigator.getGamepads) {
        const pads = navigator.getGamepads();
        const pad = pads[0] || pads[1] || pads[2] || pads[3];
        if (pad) {
          const now = performance.now();
          const btns = pad.buttons.map((b) => Boolean(b && b.pressed));
          const justPressed = (idx) => Boolean(btns[idx] && !prevPadButtons[idx]);
          const axX = pad.axes[0] || 0;
          const axY = pad.axes[1] || 0;
          const ry = pad.axes[3] || 0;
          const dirUp = btns[12] || axY < -0.55;
          const dirDown = btns[13] || axY > 0.55;
          const dirLeft = btns[14] || axX < -0.55;
          const dirRight = btns[15] || axX > 0.55;
          if ((dirUp || dirDown || dirLeft || dirRight) && now - lastMoveTs > 175) {
            lastMoveTs = now;
            if (dirUp) moveSpFocus("up");
            else if (dirDown) moveSpFocus("down");
            else if (dirLeft) moveSpFocus("left");
            else if (dirRight) moveSpFocus("right");
          }
          if (Math.abs(ry) > 0.38) {
            scrollMainArea(ry * 22);
          }
          if (justPressed(0)) activateFocused();
          else if (justPressed(1)) {
            if (oskOpen) closeOsk();
            else returnToConsole();
          } else if (justPressed(2)) {
            if (!oskOpen) openOskForBestInput();
          } else if (justPressed(3) || justPressed(8) || justPressed(9)) {
            returnToConsole();
          }
          prevPadButtons = btns;
        }
      }
      window.requestAnimationFrame(pollClassicGamepad);
    }
    window.requestAnimationFrame(pollClassicGamepad);
    let lastNeedsLogin = false;
    const scrape = () => {
      const path = window.location.pathname || "";
      const host = window.location.hostname || "";
      const isAccountsHost = host.includes("accounts.spotify.com");
      const isLoginRoute = isAccountsHost || path.startsWith("/login") || path.startsWith("/authorize");
      const hasLoginBtn = Boolean(
        document.querySelector('[data-testid="login-button"], a[href*="/login"]')
      );
      const hasUserWidget = Boolean(
        document.querySelector('[data-testid="user-widget-link"], [data-testid="user-widget-pill"]')
      );
      const hasNowPlayingWidget = Boolean(document.querySelector('[data-testid="now-playing-widget"]'));
      const hasPlayerShell = Boolean(
        document.querySelector(
          '[data-testid="now-playing-widget"], [data-testid="left-sidebar"], [data-testid="your-library"], [data-testid="top-bar"]'
        )
      );
      const needsLogin = isAccountsHost ? true : isLoginRoute || hasLoginBtn && !hasUserWidget;
      const authenticated = isAccountsHost ? false : !needsLogin && (hasUserWidget || hasNowPlayingWidget || hasPlayerShell);
      const backBtn = bar.querySelector("#cc-sp-back");
      if (backBtn) {
        backBtn.textContent = isAccountsHost ? "Cancel / Return to CouchCord" : "Back to CouchCord";
      }
      lastNeedsLogin = needsLogin;
      const showClassicChrome = isAccountsHost || classicUi || needsLogin;
      bar.classList.toggle("hidden", !showClassicChrome);
      hintsBar.classList.toggle("hidden", !showClassicChrome);
      if (!showClassicChrome && oskOpen) {
        closeOsk();
      }
      const widget = document.querySelector('[data-testid="now-playing-widget"]') || document.querySelector('[data-testid="now-playing-bar"]');
      const titleEl = widget?.querySelector(
        '[data-testid="context-item-info-title"] a, [data-testid="context-item-info-title"], [data-testid="context-item-link"]'
      ) || document.querySelector(
        '[data-testid="now-playing-bar"] [data-testid="context-item-info-title"], [data-testid="context-item-info-title"]'
      );
      let trackTitle = titleEl?.textContent?.trim() || "";
      let artistNodes = Array.from(
        widget?.querySelectorAll('[data-testid="context-item-info-subtitles"] a[href*="/artist/"]') || []
      );
      if (artistNodes.length === 0) {
        artistNodes = Array.from(widget?.querySelectorAll('a[href*="/artist/"]') || []);
      }
      if (artistNodes.length === 0) {
        artistNodes = Array.from(
          widget?.querySelectorAll('[data-testid="context-item-info-subtitles"] a') || []
        );
      }
      if (artistNodes.length === 0) {
        artistNodes = Array.from(
          widget?.querySelectorAll('[data-testid="context-item-info-subtitles"] span') || []
        ).filter((el) => el.children.length === 0);
      }
      let artistName = collectArtistNames(artistNodes);
      const coverEl = widget?.querySelector('img[data-testid="cover-art-image"], img') || document.querySelector('[data-testid="now-playing-bar"] img[data-testid="cover-art-image"], [data-testid="now-playing-bar"] img[src*="i.scdn.co"]') || null;
      let coverUrl = coverEl?.src || null;
      let albumName = "";
      if (!trackTitle && widget) {
        const aria = widget.getAttribute("aria-label") || "";
        const m = aria.match(/now playing:\s*(.+?)\s+by\s+(.+)/i);
        if (m) {
          trackTitle = m[1].trim();
          if (!artistName) artistName = dedupeArtistText(m[2].trim());
        }
      }
      const ms = navigator.mediaSession;
      if (ms?.metadata) {
        if (!trackTitle && ms.metadata.title) trackTitle = ms.metadata.title.trim();
        if (!artistName && ms.metadata.artist) artistName = dedupeArtistText(ms.metadata.artist.trim());
        if (!albumName && ms.metadata.album) albumName = ms.metadata.album.trim();
        if (!coverUrl && ms.metadata.artwork && ms.metadata.artwork.length > 0) {
          const lastArt = ms.metadata.artwork[ms.metadata.artwork.length - 1];
          if (lastArt?.src) coverUrl = lastArt.src;
        }
      }
      if (!albumName && path.startsWith("/album/")) {
        albumName = document.querySelector('[data-testid="entityTitle"] h1, main h1')?.textContent?.trim() || "";
      }
      if (!trackTitle && document.title && !document.title.startsWith("Spotify")) {
        const parts = document.title.split(/\s+[•·]\s+/);
        if (parts.length >= 2) {
          trackTitle = parts[0].trim();
          if (!artistName) artistName = dedupeArtistText(parts[1].trim());
        }
      }
      const playBtn = document.querySelector('[data-testid="control-button-playpause"]');
      const playAria = (playBtn?.getAttribute("aria-label") || "").toLowerCase();
      const playDisabled = Boolean(playBtn?.disabled || playBtn?.getAttribute("aria-disabled") === "true");
      const isPlaying = authenticated && !playDisabled && (playAria.includes("pause") || ms?.playbackState === "playing") && Boolean(trackTitle || hasNowPlayingWidget);
      const shuffleBtn = document.querySelector('[data-testid="control-button-shuffle"]');
      const shuffle = authenticated && shuffleBtn?.getAttribute("aria-checked") === "true";
      const likeBtn = document.querySelector(
        '[data-testid="now-playing-bar"] [data-testid="add-button"], [data-testid="now-playing-bar"] button[aria-label*="Remove from Your Library" i], [data-testid="now-playing-bar"] button[aria-label*="Save to Your Library" i], [data-testid="now-playing-bar"] button[aria-label*="Add to Liked" i]'
      );
      const likeAria = (likeBtn?.getAttribute("aria-label") || "").toLowerCase();
      const isLiked = Boolean(
        authenticated && likeBtn && (likeBtn.getAttribute("aria-checked") === "true" || likeAria.includes("remove from") || likeAria.includes("saved"))
      );
      const repeatBtn = document.querySelector('[data-testid="control-button-repeat"]');
      const repChecked = repeatBtn?.getAttribute("aria-checked");
      const repAria = (repeatBtn?.getAttribute("aria-label") || "").toLowerCase();
      const repeatMode = !authenticated ? "off" : repChecked === "mixed" || repChecked === "true" && repAria.includes("one") ? "track" : repChecked === "true" ? "context" : "off";
      const elapsedText = document.querySelector('[data-testid="playback-position"]')?.textContent?.trim() || "0:00";
      const durationText = document.querySelector('[data-testid="playback-duration"]')?.textContent?.trim() || "0:00";
      const progSlider = document.querySelector(
        '[data-testid="playback-progressbar"] input[type="range"]'
      );
      let progressPct = 0;
      if (progSlider) {
        const val = Number(progSlider.value) || 0;
        const max = Number(progSlider.max) || 100;
        progressPct = max > 0 ? Math.max(0, Math.min(100, Math.round(val / max * 100))) : 0;
      }
      const volSlider = document.querySelector(
        '[data-testid="volume-bar"] input[type="range"]'
      );
      let volume = 100;
      if (volSlider) {
        const max = Number(volSlider.max) || 1;
        const val = Number(volSlider.value);
        if (Number.isFinite(val)) {
          volume = max <= 1.5 ? Math.round(val * 100) : Math.round(val / max * 100);
        }
      }
      const urlView = path.startsWith("/search") ? "search" : path.startsWith("/collection/tracks") ? "liked" : path.startsWith("/queue") ? "queue" : path.startsWith("/lyrics") ? "lyrics" : path === "/" || path.startsWith("/home") ? "home" : "playlists";
      if (path !== lastSeenPath) {
        lastSeenPath = path;
        if (Date.now() - lastViewCmdAt > 2500) {
          desiredView = urlView;
        }
      }
      activeView = desiredView || urlView;
      const activeCollectionTitle = activeView === "playlists" || activeView === "liked" ? document.querySelector('[data-testid="entityTitle"] h1, main h1')?.textContent?.trim() || "" : "";
      collectionTargetMap.clear();
      const libraryCollections = [];
      const mainCollections = [];
      const seenKeys = /* @__PURE__ */ new Set();
      const addCollection = (targetList, key, title, subtitle, kind, cover, clickEl) => {
        if (!key || !title || seenKeys.has(key)) return;
        seenKeys.add(key);
        if (clickEl) collectionTargetMap.set(key, clickEl);
        const resolvedCover = cover || hrefCoverMap.get(key) || null;
        if (resolvedCover && key.startsWith("/")) {
          hrefCoverMap.set(key, resolvedCover);
        }
        targetList.push({
          id: key,
          title,
          subtitle,
          kind,
          coverUrl: resolveCoverUrl(resolvedCover),
          href: key,
          isActive: Boolean(key.startsWith("/") && path.startsWith(key))
        });
      };
      const sidebarRoot = document.querySelector('[role="grid"][aria-label="Your Library"], [data-testid="left-sidebar"], nav[aria-label*="Main" i], nav') || null;
      if (sidebarRoot) {
        const sidebarRows = Array.from(
          sidebarRoot.querySelectorAll(
            '[role="row"], [role="listitem"], [data-testid="rootlist-item"], a[href*="/playlist/"], a[href*="/collection/tracks"], a[href*="/album/"], a[href*="/artist/"]'
          )
        );
        sidebarRows.forEach((el, idx) => {
          if (libraryCollections.length >= 24) return;
          const row = el.closest('[role="row"], [role="listitem"], li') || el;
          if (!(row.textContent || "").trim()) return;
          const link = el.matches("a[href]") ? el : row.querySelector("a[href]");
          const rawHref = link?.getAttribute("href") || "";
          const href = normalizeHref(rawHref);
          const titleNode = row.querySelector(
            '[data-encore-id="listRowTitle"], [class*="ListRowTitle"], [data-testid="entity-title"], p, span'
          );
          const rawTitle = titleNode?.textContent?.trim() || row.getAttribute("aria-label")?.trim() || link?.textContent?.trim() || "";
          if (!rawTitle || rawTitle.length < 2) return;
          if (/^(home|search|your library|create playlist|playlists|albums|artists|recents)$/i.test(rawTitle)) return;
          const key = href || `sp-lib://${idx}:${rawTitle.slice(0, 32)}`;
          const sub = row.querySelector('[data-encore-id="listRowSubtitle"]')?.textContent?.trim() || (key.includes("/collection/tracks") || /liked songs/i.test(rawTitle) ? "Liked Songs" : key.includes("/album/") ? "Album" : key.includes("/artist/") ? "Artist" : "Library");
          const img = row.querySelector("img");
          const imgUrl = extractImgUrl(img);
          if (imgUrl && href) hrefCoverMap.set(href, imgUrl);
          const clickTarget = link || row.querySelector('[role="button"], button, div[tabindex]') || row;
          const kind = key.includes("/album/") ? "album" : key.includes("/collection/") || /liked songs/i.test(rawTitle) ? "liked" : "playlist";
          addCollection(libraryCollections, key, rawTitle, sub, kind, imgUrl, clickTarget);
        });
      }
      const mainRoot = document.querySelector("main");
      if (mainRoot) {
        Array.from(mainRoot.querySelectorAll("img")).forEach((img) => {
          if (img.loading === "lazy") img.loading = "eager";
          const url = extractImgUrl(img);
          const aHref = normalizeHref(img.closest("a[href]")?.getAttribute("href"));
          if (url && aHref) hrefCoverMap.set(aHref, url);
        });
        Array.from(mainRoot.querySelectorAll("a[href]")).forEach((a) => {
          const href = normalizeHref(a.getAttribute("href"));
          if (!href) return;
          const imgUrl = extractImgUrl(a.querySelector("img"));
          if (imgUrl) hrefCoverMap.set(href, imgUrl);
        });
        const sections = Array.from(mainRoot.querySelectorAll("section"));
        const containers = sections.length > 0 ? sections : [mainRoot];
        for (const sec of containers) {
          if (mainCollections.length >= 32) break;
          const heading = sec.querySelector('h2, h1, [data-testid="shelf-title"], a[href*="/section/"]')?.textContent?.trim() || sec.getAttribute("aria-label")?.trim() || "";
          const cards = Array.from(
            sec.querySelectorAll(
              '[data-testid="card"], [data-encore-id="card"], [data-testid="top-result-card"], [class*="-card"][role="group"]'
            )
          );
          const cardTargets = cards.length > 0 ? cards : Array.from(
            sec.querySelectorAll(
              'a[href*="/playlist/"], a[href*="/album/"], a[href*="/station/"], a[href*="/show/"]'
            )
          );
          for (const card of cardTargets) {
            if (mainCollections.length >= 32) break;
            const anchor = card.matches("a[href]") ? card : card.querySelector('a[href*="/album/"]') || card.querySelector('a[href*="/playlist/"]') || card.querySelector('a[href*="/station/"]') || card.querySelector('a[href*="/show/"]') || card.querySelector('a[href*="/track/"]') || card.querySelector('a[href*="/artist/"]') || card.querySelector("a[href]");
            const clickEl = card.querySelector('[data-testid="card-click-handler"]') || anchor || card;
            const href = normalizeHref(anchor?.getAttribute("href"));
            const title = card.querySelector('[data-encore-id="cardTitle"], [data-testid="card-title"], a[title], p')?.textContent?.trim() || anchor?.getAttribute("title")?.trim() || anchor?.textContent?.trim() || "";
            if (!title || title.length < 2) continue;
            const kind = href.includes("/album/") ? "album" : href.includes("/station/") || /radio|mix|station/i.test(heading + " " + title) ? "station" : href.includes("/artist/") ? "artist" : "playlist";
            const rawSub = card.querySelector('[data-encore-id="cardSubtitle"], [data-testid="card-subtitle"]')?.textContent?.trim() || "";
            const subtitle = [heading, rawSub || (kind === "station" ? "Station" : kind === "album" ? "Album" : "Playlist")].filter(Boolean).join(" \u2022 ");
            const cardRoot = card.closest(
              '[data-testid="card"], [data-encore-id="card"], [role="group"], [class*="-card" i], li, article'
            ) || card;
            let cardCover = extractImgUrl(card.querySelector("img")) || extractImgUrl(cardRoot.querySelector("img")) || (href ? hrefCoverMap.get(href) || null : null);
            if (!cardCover) {
              let anc = card.parentElement;
              for (let depth = 0; depth < 3 && anc && anc !== sec; depth += 1) {
                const imgs = anc.querySelectorAll("img");
                if (imgs.length === 1 || imgs.length <= 2 && anc.matches('[class*="card" i], [role="group"]')) {
                  const candidate = extractImgUrl(imgs[0]);
                  if (candidate) {
                    cardCover = candidate;
                    break;
                  }
                }
                anc = anc.parentElement;
              }
            }
            if (cardCover && href && !href.includes("/artist/")) hrefCoverMap.set(href, cardCover);
            const key = href && !href.includes("/artist/") ? href : `sp-main://${href || "card"}:${title.toLowerCase().slice(0, 32)}`;
            addCollection(mainCollections, key, title, subtitle, kind, cardCover, clickEl);
          }
        }
      }
      const activeHeaderImg = extractImgUrl(
        document.querySelector(
          'main [data-testid="entityTitle"] ~ div img, [data-testid="album-page"] header img, [data-testid="playlist-page"] header img, main section:first-child header img, main [data-testid="top-bar"] ~ div img'
        ) || document.querySelector('[data-testid="entityTitle"]')?.closest("section, div")?.parentElement?.querySelector("img")
      );
      const activeCollectionCover = activeHeaderImg || hrefCoverMap.get(path) || null;
      if (activeCollectionCover && path.startsWith("/")) {
        hrefCoverMap.set(path, activeCollectionCover);
      }
      const collections = activeView === "home" || activeView === "search" ? [...mainCollections, ...libraryCollections].slice(0, 32) : [...libraryCollections, ...mainCollections].slice(0, 32);
      trackRowMap.clear();
      const tracks = [];
      const seenTrackKeys = /* @__PURE__ */ new Set();
      const primaryRows = Array.from(document.querySelectorAll('[data-testid="tracklist-row"]'));
      const rows = primaryRows.length > 0 ? primaryRows : Array.from(
        document.querySelectorAll(
          '[data-testid="track-list"] [role="row"], main [role="row"][aria-rowindex]'
        )
      );
      for (const row of rows) {
        if (tracks.length >= 36) break;
        if (row.parentElement?.closest('[data-testid="tracklist-row"]')) continue;
        const tLink = row.querySelector(
          '[data-testid="internal-track-link"], a[href*="/track/"]'
        );
        const tTitle = tLink?.textContent?.trim() || row.querySelector('[data-encore-id="text"], div[dir="auto"]')?.textContent?.trim() || "";
        if (!tTitle || /^(#|title)$/i.test(tTitle)) continue;
        const tArtists = collectArtistNames(row.querySelectorAll('a[href*="/artist/"]'));
        const tAlbumEl = row.querySelector('a[href*="/album/"]');
        const tAlbum = tAlbumEl?.textContent?.trim() || "";
        const tAlbumHref = normalizeHref(tAlbumEl?.getAttribute("href"));
        const tHref = normalizeHref(tLink?.getAttribute("href"));
        const dedupeKey = `${tHref || tTitle.toLowerCase()}::${tArtists.toLowerCase()}`;
        if (seenTrackKeys.has(dedupeKey)) continue;
        seenTrackKeys.add(dedupeKey);
        const durMatch = (row.textContent || "").match(/\b\d{1,2}:\d{2}\b/g);
        const duration = durMatch ? durMatch[durMatch.length - 1] : "";
        const rowImg = extractImgUrl(row.querySelector("img"));
        const rowCover = rowImg || (tAlbumHref ? hrefCoverMap.get(tAlbumHref) || null : null) || activeCollectionCover;
        const rowPlaying = Boolean(row.querySelector('button[aria-label*="Pause" i]')) || Boolean(trackTitle) && tTitle.toLowerCase() === trackTitle.toLowerCase() && isPlaying;
        const idx = tracks.length;
        trackRowMap.set(idx, row);
        tracks.push({
          id: `sp-tr-${idx}`,
          title: tTitle,
          artist: tArtists,
          album: tAlbum,
          duration,
          coverUrl: resolveCoverUrl(rowCover),
          href: tHref,
          isPlaying: rowPlaying
        });
      }
      const lyricsLines = [];
      let activeLyricIndex = null;
      if (activeView === "lyrics") {
        const npvMoreBtn = document.querySelector('[data-testid="lyrics-npv-section"] button');
        const existingNpvLines = document.querySelectorAll('[data-testid="lyrics-line"]').length;
        if (npvMoreBtn && existingNpvLines > 0 && existingNpvLines <= 10) {
          npvMoreBtn.click();
        }
        const fsEls = Array.from(document.querySelectorAll('[data-testid="fullscreen-lyric"]'));
        const npvEls = Array.from(document.querySelectorAll('[data-testid="lyrics-line"]'));
        const lyricEls = fsEls.length > 0 ? fsEls : npvEls;
        let brightIdx = null;
        let passedLastIdx = null;
        for (const el of lyricEls) {
          const line = (el.textContent || "").replace(/\s+/g, " ").trim();
          if (!line) continue;
          const idx = lyricsLines.length;
          lyricsLines.push(line);
          const inner = el.querySelector("p, div, span") || el;
          const col = window.getComputedStyle(el).color;
          const innerCol = window.getComputedStyle(inner).color;
          const isPureWhite = col === "rgb(255, 255, 255)" || innerCol === "rgb(255, 255, 255)";
          if (isPureWhite || el.getAttribute("aria-current") === "true") {
            brightIdx = idx;
          }
          const clsStr = el.className || "";
          if (/(active|current|highlight)/i.test(clsStr)) {
            passedLastIdx = idx;
          }
          if (lyricsLines.length >= 160) break;
        }
        activeLyricIndex = brightIdx ?? passedLastIdx;
      }
      return {
        active: true,
        authenticated,
        needsLogin,
        classicUi,
        isPlaying,
        isLiked,
        shuffle,
        repeatMode,
        volume: Math.max(0, Math.min(100, volume)),
        trackTitle,
        artistName,
        albumName,
        coverUrl: resolveCoverUrl(coverUrl),
        elapsedText,
        durationText,
        progressPct,
        activeCollectionTitle,
        collections,
        tracks,
        lyricsLines,
        activeLyricIndex,
        activeView,
        searchQuery,
        devices: deviceCache,
        activeDeviceName
      };
    };
    let deviceCache = [];
    let activeDeviceName = "";
    const findDevicePickerButton = () => document.querySelector(
      '[data-testid="device-picker-button"], [data-testid="connect-device-button"], button[aria-label*="Connect to a device" i], [data-testid="now-playing-bar"] button[aria-label*="device" i]'
    );
    const deviceNameFor = (el) => {
      const raw = (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim();
      return raw.replace(/^(connect to|play on|transfer to|switch to)\s+/i, "").replace(/\s*(current device|this device|active|connected)$/i, "").trim();
    };
    const deviceMenuItems = () => {
      const roots = Array.from(
        document.querySelectorAll(
          '[data-testid="device-picker"], [data-testid="device-list"], [data-testid*="device-picker"], [aria-label*="device" i][role="dialog"], [role="dialog"]'
        )
      ).filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return false;
        const txt = (el.textContent || "").toLowerCase();
        return txt.includes("device") || txt.includes("connect") || txt.includes("computer") || txt.includes("speaker") || txt.includes("tv");
      });
      const items = [];
      for (const root of roots) {
        const candidates = Array.from(
          root.querySelectorAll('[role="menuitem"], [role="option"], [role="button"], button')
        );
        for (const el of candidates) {
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          const text = (el.textContent || "").replace(/\s+/g, " ").trim();
          if (!text || text.length > 80) continue;
          if (/download|premium|learn more|browse|what's new|log out|help/i.test(text)) continue;
          if (items.some((existing) => existing === el || existing.contains(el) || el.contains(existing))) continue;
          items.push(el);
        }
      }
      return items;
    };
    const scrapeDevices = () => {
      const found = [];
      const seen = /* @__PURE__ */ new Set();
      deviceMenuItems().forEach((item, idx) => {
        const name = deviceNameFor(item);
        if (!name || seen.has(name.toLowerCase())) return;
        const raw = `${item.textContent || ""} ${item.getAttribute("aria-label") || ""}`.toLowerCase();
        const active = item.getAttribute("aria-checked") === "true" || /current device|this device|active|connected/i.test(raw) || Boolean(
          item.querySelector('[data-testid*="check" i], svg[aria-label*="check" i]')
        );
        seen.add(name.toLowerCase());
        found.push({ id: `sp-device-${idx}`, name, active });
      });
      return found;
    };
    const pushState = (force = false) => {
      const snap = scrape();
      if (!force && !firstReadySent && !snap.needsLogin) {
        const elapsed = Date.now() - bootStartedAt;
        const hydrated = snap.authenticated && (snap.collections.length > 0 || snap.tracks.length > 0);
        if (!hydrated && elapsed < 2600) {
          return;
        }
      }
      if (snap.authenticated || snap.needsLogin) {
        firstReadySent = true;
      }
      const sig = JSON.stringify(snap);
      if (!force && sig === lastSig) return;
      lastSig = sig;
      void spInvoke("report_spotify_state", { statePayload: snap });
    };
    const schedulePush = () => {
      if (debounceTimer !== null) return;
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        pushState();
      }, firstReadySent ? 280 : 420);
    };
    const obs = new MutationObserver(() => schedulePush());
    obs.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-label", "aria-checked", "value"]
    });
    window.setInterval(() => pushState(), 1800);
    window.setInterval(() => {
      if (activeView === "lyrics") {
        pushState();
      }
    }, 480);
    window.__CC_SPOTIFY_SET_CLASSIC__ = (enabled) => {
      classicUi = Boolean(enabled);
      pushState(true);
      if (classicUi) {
        window.setTimeout(() => {
          const pool = getNavFocusables();
          if (pool.length > 0 && (!focusedEl || !document.body.contains(focusedEl))) {
            setFocusedElement(pool[0], false);
          }
        }, 120);
      }
    };
    window.__CC_SPOTIFY_CMD__ = (payload) => {
      const action = payload?.action || "";
      const value = payload?.value || "";
      const num = typeof payload?.num === "number" ? payload.num : null;
      if (action === "toggle-play") {
        document.querySelector('[data-testid="control-button-playpause"]')?.click();
      } else if (action === "next") {
        document.querySelector('[data-testid="control-button-skip-forward"]')?.click();
      } else if (action === "prev") {
        document.querySelector('[data-testid="control-button-skip-back"]')?.click();
      } else if (action === "shuffle") {
        document.querySelector('[data-testid="control-button-shuffle"]')?.click();
      } else if (action === "repeat") {
        document.querySelector('[data-testid="control-button-repeat"]')?.click();
      } else if (action === "toggle-like") {
        document.querySelector(
          '[data-testid="now-playing-bar"] [data-testid="add-button"], [data-testid="now-playing-bar"] button[aria-label*="Your Library" i], [data-testid="now-playing-bar"] button[aria-label*="Liked" i]'
        )?.click();
        window.setTimeout(() => pushState(true), 250);
      } else if (action === "play-context") {
        document.querySelector(
          '[data-testid="action-bar-row"] [data-testid="play-button"], main [data-testid="play-button"]'
        )?.click();
        window.setTimeout(() => pushState(true), 400);
      } else if (action === "seek" && num !== null) {
        const targetPct = Math.max(0, Math.min(100, num));
        const barWrap = document.querySelector('[data-testid="playback-progressbar"]');
        const slider = barWrap?.querySelector('input[type="range"]');
        if (slider) {
          const max = Number(slider.max) || 100;
          setReactInputValue(slider, String(targetPct / 100 * max));
        }
        const prog = barWrap?.querySelector('[data-testid="progress-bar"]') || barWrap;
        if (prog) {
          const r = prog.getBoundingClientRect();
          if (r.width > 4) {
            const clientX = r.left + r.width * targetPct / 100;
            const clientY = r.top + r.height / 2;
            prog.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX, clientY }));
            prog.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX, clientY }));
            prog.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX, clientY }));
            prog.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX, clientY }));
          }
        }
        window.setTimeout(() => pushState(true), 250);
      } else if (action === "sync") {
        pushState(true);
        window.setTimeout(() => pushState(true), 450);
      } else if (action === "fetch-devices") {
        const existing = scrapeDevices();
        const btn = findDevicePickerButton();
        if (existing.length === 0 && btn) btn.click();
        const applyDevices = () => {
          const found = scrapeDevices();
          if (found.length > 0) deviceCache = found;
          const active = found.find((d) => d.active);
          if (active) activeDeviceName = active.name;
          pushState(true);
        };
        window.setTimeout(applyDevices, existing.length > 0 ? 40 : 300);
        window.setTimeout(applyDevices, 750);
      } else if (action === "select-device" && value) {
        const want = value.trim().toLowerCase();
        const items = deviceMenuItems();
        const btn = findDevicePickerButton();
        if (items.length === 0 && btn) btn.click();
        const choose = () => {
          const menu = deviceMenuItems();
          const target = menu.find((el) => deviceNameFor(el).toLowerCase() === want) || menu.find((el) => deviceNameFor(el).toLowerCase().includes(want)) || menu[Number(value)];
          if (!target) return false;
          const chosenName = deviceNameFor(target) || value;
          target.click();
          activeDeviceName = chosenName;
          deviceCache = deviceCache.map((d) => ({ ...d, active: d.name === chosenName }));
          window.setTimeout(() => pushState(true), 260);
          window.setTimeout(() => pushState(true), 850);
          return true;
        };
        if (!choose()) {
          window.setTimeout(() => {
            if (!choose()) pushState(true);
          }, 280);
        }
      } else if (action === "set-volume" && num !== null) {
        const targetPct = Math.max(0, Math.min(100, num));
        const volBar = document.querySelector('[data-testid="volume-bar"]');
        const slider = volBar?.querySelector('input[type="range"]');
        if (slider) {
          const max = Number(slider.max) || 1;
          const scaled = max <= 1.5 ? targetPct / 100 : targetPct / 100 * max;
          setReactInputValue(slider, String(scaled));
        }
        const prog = volBar?.querySelector('[data-testid="progress-bar"]');
        if (prog) {
          const r = prog.getBoundingClientRect();
          if (r.width > 4) {
            const clientX = r.left + r.width * targetPct / 100;
            const clientY = r.top + r.height / 2;
            prog.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX, clientY }));
            prog.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX, clientY }));
            prog.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX, clientY }));
            prog.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX, clientY }));
          }
        }
      } else if (action === "play-collection" && value) {
        desiredView = "playlists";
        lastViewCmdAt = Date.now();
        const mapped = collectionTargetMap.get(value);
        const link = mapped && document.body.contains(mapped) ? mapped : value.startsWith("/") ? document.querySelector(`a[href="${CSS.escape(value)}"]`) : null;
        if (link) {
          link.click();
        } else if (value.startsWith("/")) {
          window.history.pushState({}, "", value);
          window.dispatchEvent(new PopStateEvent("popstate"));
        }
        if (num === 1) {
          window.setTimeout(() => {
            document.querySelector('[data-testid="action-bar-row"] [data-testid="play-button"]')?.click();
          }, 750);
        }
        window.setTimeout(() => pushState(true), 400);
        window.setTimeout(() => pushState(true), 950);
        window.setTimeout(() => pushState(true), 1600);
      } else if (action === "play-track") {
        const row = (num !== null ? trackRowMap.get(num) : null) || Array.from(document.querySelectorAll('[data-testid="tracklist-row"]')).find(
          (r) => num !== null && r === document.querySelectorAll('[data-testid="tracklist-row"]')[num] || value && (r.textContent || "").toLowerCase().includes(value.toLowerCase())
        );
        if (row) {
          const playBtn = row.querySelector(
            '[data-testid="tracklist-row-play-button"], button[aria-label*="Play " i]'
          );
          if (playBtn) {
            playBtn.click();
          } else {
            row.click();
            row.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
          }
        }
        window.setTimeout(() => pushState(true), 450);
      } else if (action === "search") {
        searchQuery = value;
        desiredView = "search";
        activeView = "search";
        lastViewCmdAt = Date.now();
        const navSearch = document.querySelector(
          'a[href="/search"], [data-testid="global-nav-bar"] button[aria-label="Search" i], [data-testid="global-nav-bar"] input[type="search"]'
        );
        if (!window.location.pathname.startsWith("/search")) {
          if (navSearch) {
            navSearch.click();
          } else {
            window.history.pushState({}, "", "/search");
            window.dispatchEvent(new PopStateEvent("popstate"));
          }
        }
        let attempts = 0;
        const applySearch = () => {
          const input = document.querySelector(
            '[data-testid="search-input"], input[type="search"], input[placeholder*="What do you want" i]'
          );
          if (input) {
            input.focus();
            setReactInputValue(input, value);
            input.dispatchEvent(
              new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true })
            );
            window.setTimeout(() => pushState(true), 550);
            window.setTimeout(() => pushState(true), 1200);
            window.setTimeout(() => pushState(true), 2100);
            return;
          }
          attempts += 1;
          if (attempts < 16) {
            window.setTimeout(applySearch, 150);
          }
        };
        window.setTimeout(applySearch, 160);
      } else if (action === "set-view") {
        desiredView = value || "playlists";
        activeView = desiredView;
        lastViewCmdAt = Date.now();
        if (value === "home") {
          const homeBtn = document.querySelector(
            'a[href="/"], button[aria-label="Home" i], [data-testid="home-button"]'
          );
          if (homeBtn) homeBtn.click();
          else {
            window.history.pushState({}, "", "/");
            window.dispatchEvent(new PopStateEvent("popstate"));
          }
        } else if (value === "liked") {
          const expandBtn = document.querySelector('button[aria-label="Expand Your Library" i]');
          if (expandBtn) expandBtn.click();
          const likedEl = document.querySelector('a[href="/collection/tracks"]') || Array.from(
            document.querySelectorAll('[role="grid"][aria-label="Your Library"] [role="row"]')
          ).find((r) => /liked songs/i.test(r.textContent || ""));
          if (likedEl) {
            (likedEl.querySelector('[role="button"], button, a') || likedEl).click();
          } else {
            window.history.pushState({}, "", "/collection/tracks");
            window.dispatchEvent(new PopStateEvent("popstate"));
          }
        } else if (value === "queue") {
          const qBtn = document.querySelector(
            '[data-testid="control-button-queue"], a[href="/queue"]'
          );
          if (qBtn) {
            if (!window.location.pathname.startsWith("/queue")) qBtn.click();
          } else {
            window.history.pushState({}, "", "/queue");
            window.dispatchEvent(new PopStateEvent("popstate"));
          }
        } else if (value === "lyrics") {
          const npvMoreBtn = document.querySelector('[data-testid="lyrics-npv-section"] button');
          if (npvMoreBtn) {
            npvMoreBtn.click();
          } else {
            const lBtn = document.querySelector(
              '[data-testid="lyrics-button"], a[href="/lyrics"]'
            );
            if (lBtn) {
              if (lBtn.getAttribute("aria-pressed") !== "true" && !window.location.pathname.startsWith("/lyrics")) {
                lBtn.click();
              }
            } else {
              window.history.pushState({}, "", "/lyrics");
              window.dispatchEvent(new PopStateEvent("popstate"));
            }
          }
        } else if (value === "search") {
          const sBtn = document.querySelector(
            'a[href="/search"], [data-testid="global-nav-bar"] button[aria-label="Search" i], [data-testid="global-nav-bar"] input[type="search"]'
          );
          if (!window.location.pathname.startsWith("/search")) {
            if (sBtn) sBtn.click();
            else {
              window.history.pushState({}, "", "/search");
              window.dispatchEvent(new PopStateEvent("popstate"));
            }
          }
        } else {
          const expandBtn = document.querySelector('button[aria-label="Expand Your Library" i]');
          if (expandBtn) expandBtn.click();
          const p = window.location.pathname || "";
          if (p.startsWith("/search") || p.startsWith("/queue") || p.startsWith("/lyrics") || p.startsWith("/collection/tracks")) {
            const homeBtn = document.querySelector(
              'a[href="/"], button[aria-label="Home" i], [data-testid="home-button"]'
            );
            if (homeBtn) homeBtn.click();
            else {
              window.history.pushState({}, "", "/");
              window.dispatchEvent(new PopStateEvent("popstate"));
            }
          }
        }
        window.setTimeout(() => pushState(true), 250);
        window.setTimeout(() => pushState(true), 750);
        window.setTimeout(() => pushState(true), 1400);
      }
      window.setTimeout(() => pushState(true), 180);
    };
    pushState(true);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSpotifyBridge, { once: true });
  } else {
    initSpotifyBridge();
  }
})();
