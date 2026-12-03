// =====================================================================
// SHARED AUTHENTICATION, PERSISTENT DEVICE SESSION & NATIVE DIALOG
// =====================================================================
(function (global) {
  "use strict";

  const PUBLIC_SUPABASE_URL = "https://ogmjfsvkemzqzgynrgsi.supabase.co";
  const PUBLIC_SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9nbWpmc3ZrZW16cXpneW5yZ3NpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxNzI3MzIsImV4cCI6MjExMTc0ODczMn0.BUUfkXBlMw4SJG2l-pTiAKxFiNYeglBtz7UbLwlV0-c";
  const LEGACY_DEAD_HOST = "hpsuubkkokftyexcciwv.supabase.co";
  const AUTH_STORAGE_KEY = "srtle-auth-token";
  const REMEMBER_KEY = "srtle-remember-device";
  const DEVICE_ACCOUNT_KEY = "srtle-device-account";

  let cachedClient = null;
  let cachedConfigSignature = null;

  function cleanStaleConfig() {
    try {
      const savedUrl = localStorage.getItem("srtle-supabase-url") || "";
      if (savedUrl.includes(LEGACY_DEAD_HOST)) {
        localStorage.removeItem("srtle-supabase-url");
        localStorage.removeItem("srtle-supabase-key");
      }
    } catch (_) {
      // Ignore storage access errors in restricted modes
    }
  }

  function getRememberDevice() {
    try {
      return localStorage.getItem(REMEMBER_KEY) !== "false";
    } catch (_) {
      return true;
    }
  }

  function setRememberDevice(remember) {
    try {
      localStorage.setItem(REMEMBER_KEY, remember ? "true" : "false");
      if (!remember) {
        // Move existing session token to sessionStorage if switching away from persistent mode
        const existing = localStorage.getItem(AUTH_STORAGE_KEY);
        if (existing) {
          sessionStorage.setItem(AUTH_STORAGE_KEY, existing);
          localStorage.removeItem(AUTH_STORAGE_KEY);
        }
      } else {
        const sessionVal = sessionStorage.getItem(AUTH_STORAGE_KEY);
        if (sessionVal) {
          localStorage.setItem(AUTH_STORAGE_KEY, sessionVal);
          sessionStorage.removeItem(AUTH_STORAGE_KEY);
        }
      }
    } catch (_) {
      // Ignore storage failures
    }
  }

  // Adaptive storage lets Supabase persist refresh tokens in localStorage by default ("save device")
  // or fall back to sessionStorage when "Remember this device" is explicitly turned off.
  const adaptiveStorage = {
    getItem(key) {
      try {
        if (getRememberDevice()) {
          return localStorage.getItem(key) ?? sessionStorage.getItem(key);
        }
        return sessionStorage.getItem(key);
      } catch (_) {
        return null;
      }
    },
    setItem(key, value) {
      try {
        if (getRememberDevice()) {
          localStorage.setItem(key, value);
          sessionStorage.removeItem(key);
        } else {
          sessionStorage.setItem(key, value);
          localStorage.removeItem(key);
        }
      } catch (_) {
        // Ignore quota / privacy mode errors
      }
    },
    removeItem(key) {
      try {
        localStorage.removeItem(key);
        sessionStorage.removeItem(key);
      } catch (_) {
        // Ignore errors
      }
    }
  };

  function getSupabaseConfig() {
    cleanStaleConfig();
    const winCfg = global.SUPABASE_CONFIG || {};
    let storedUrl = "";
    let storedKey = "";
    try {
      storedUrl = localStorage.getItem("srtle-supabase-url") || "";
      storedKey = localStorage.getItem("srtle-supabase-key") || "";
    } catch (_) {}

    const url =
      storedUrl ||
      (winCfg.url && !String(winCfg.url).includes(LEGACY_DEAD_HOST) ? winCfg.url : "") ||
      PUBLIC_SUPABASE_URL;
    const anonKey =
      (storedUrl && storedKey ? storedKey : "") ||
      (winCfg.url && !String(winCfg.url).includes(LEGACY_DEAD_HOST) ? winCfg.anonKey : "") ||
      PUBLIC_SUPABASE_ANON_KEY;

    return { url, anonKey };
  }

  function createClient() {
    if (!global.supabase || typeof global.supabase.createClient !== "function") {
      return null;
    }
    const { url, anonKey } = getSupabaseConfig();
    if (!url || !anonKey) return null;

    const sig = `${url}|${anonKey}`;
    if (cachedClient && cachedConfigSignature === sig) {
      return cachedClient;
    }

    cachedClient = global.supabase.createClient(url, anonKey, {
      auth: {
        storageKey: AUTH_STORAGE_KEY,
        storage: adaptiveStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
    cachedConfigSignature = sig;
    return cachedClient;
  }

  function saveDeviceAccount(user) {
    if (!user) return;
    try {
      const displayName =
        (user.user_metadata && user.user_metadata.full_name) ||
        (user.email ? user.email.split("@")[0] : "مستخدم");
      localStorage.setItem(
        DEVICE_ACCOUNT_KEY,
        JSON.stringify({
          userId: user.id,
          email: user.email || "",
          displayName,
          lastSignInAt: new Date().toISOString()
        })
      );
    } catch (_) {}
  }

  function getDeviceAccount() {
    try {
      const raw = localStorage.getItem(DEVICE_ACCOUNT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function getCurrentPageTarget() {
    try {
      const path = global.location.pathname || "";
      const file = path.split("/").pop() || "index.html";
      return file || "index.html";
    } catch (_) {
      return "index.html";
    }
  }

  function buildLoginUrl(nextTarget) {
    const target = nextTarget || getCurrentPageTarget();
    if (target === "login.html") return "login.html";
    return `login.html?next=${encodeURIComponent(target)}`;
  }

  function safeRedirectTarget(rawNext) {
    const allowed = new Set(["index.html", "mock6.html", "step.html"]);
    if (rawNext && allowed.has(rawNext)) return rawNext;
    return "index.html";
  }

  function mergeChapterProgressMaps(localMap, cloudMap) {
    const merged = {};
    const allChapters = new Set([
      ...Object.keys(cloudMap || {}),
      ...Object.keys(localMap || {})
    ]);

    allChapters.forEach((chapId) => {
      if (chapId.startsWith("_")) return;
      const cloudChap = (cloudMap && cloudMap[chapId]) || {};
      const localChap = (localMap && localMap[chapId]) || {};
      const answered = Object.assign(
        {},
        cloudChap.answered || {},
        localChap.answered || {}
      );

      let correct = 0;
      let wrong = 0;
      Object.keys(answered).forEach((qId) => {
        if (answered[qId] === true) correct++;
        else wrong++;
      });

      merged[chapId] = { correct, wrong, answered };
    });

    return merged;
  }

  // Native accessible <dialog> confirmation following Modern Web Guidance:
  // - showModal() for blocking top-layer UI
  // - autofocus on the safe cancel button
  // - resets dialog.returnValue on close
  // - light-dismiss via closedby="any" + pointer fallback
  function confirmDialog({
    title = "تأكيد الإجراء",
    message = "",
    confirmText = "نعم، تأكيد",
    cancelText = "إلغاء",
    danger = true
  }) {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "srtle-dialog";
      const titleId = `srtle-dialog-title-${Date.now()}`;
      dialog.setAttribute("aria-labelledby", titleId);
      dialog.setAttribute("closedby", "any");

      dialog.innerHTML = `
        <div class="srtle-dialog-card">
          <h1 id="${titleId}" class="srtle-dialog-title">${escapeHtml(title)}</h1>
          <p class="srtle-dialog-desc">${escapeHtml(message)}</p>
          <form method="dialog" class="srtle-dialog-actions">
            <button type="submit" value="cancel" class="btn btn-secondary srtle-dialog-cancel" autofocus>${escapeHtml(cancelText)}</button>
            <button type="submit" value="confirm" class="btn ${danger ? "btn-danger" : "btn-primary"} srtle-dialog-confirm">${escapeHtml(confirmText)}</button>
          </form>
        </div>
      `;

      document.body.appendChild(dialog);

      // Progressive light-dismiss fallback when `closedby` is unsupported (e.g. Safari)
      if (!("closedBy" in HTMLDialogElement.prototype)) {
        let pressedOutside = false;
        const isOutside = (e) => {
          const r = dialog.getBoundingClientRect();
          return (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          );
        };
        dialog.addEventListener("pointerdown", (e) => {
          pressedOutside = isOutside(e);
        });
        dialog.addEventListener("pointerup", (e) => {
          if (pressedOutside && isOutside(e)) dialog.close("");
        });
      }

      dialog.addEventListener("close", () => {
        const result = dialog.returnValue === "confirm";
        dialog.returnValue = "";
        dialog.remove();
        resolve(result);
      });

      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.remove();
        resolve(global.confirm(`${title}\n\n${message}`));
      }
    });
  }

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
  }

  global.SRTLEAuth = {
    getSupabaseConfig,
    createClient,
    getRememberDevice,
    setRememberDevice,
    saveDeviceAccount,
    getDeviceAccount,
    buildLoginUrl,
    safeRedirectTarget,
    mergeChapterProgressMaps,
    confirmDialog,
    escapeHtml
  };
})(window);
