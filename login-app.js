// =====================================================================
// LOGIN & PERSISTENT ACCOUNT PAGE LOGIC
// =====================================================================
(function () {
  "use strict";

  let supabaseClient = null;

  document.addEventListener("DOMContentLoaded", async () => {
    initTheme();
    initPasswordToggles();
    initTabs();
    initRememberCheckboxes();

    supabaseClient = window.SRTLEAuth ? window.SRTLEAuth.createClient() : null;
    if (!supabaseClient) {
      showStatus("login-status", "تعذر الاتصال بخدمة المصادقة. تأكد من الاتصال بالإنترنت.", "is-error");
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const nextPage = window.SRTLEAuth.safeRedirectTarget(params.get("next"));
    const requestedTab = params.get("tab");
    if (requestedTab === "signup") {
      activateTab("signup");
    }

    // Show saved device account email shortcut if available
    const savedDevice = window.SRTLEAuth.getDeviceAccount();
    if (savedDevice && savedDevice.email) {
      const pill = document.getElementById("device-saved-pill");
      const emailSpan = document.getElementById("device-saved-email");
      const fillBtn = document.getElementById("btn-fill-saved-email");
      emailSpan.textContent = savedDevice.email;
      pill.hidden = false;
      fillBtn.addEventListener("click", () => {
        const emailInput = document.getElementById("signin-email");
        emailInput.value = savedDevice.email;
        document.getElementById("signin-password").focus();
      });
      if (!document.getElementById("signin-email").value) {
        document.getElementById("signin-email").value = savedDevice.email;
      }
    }

    bindAuthForms(nextPage);
    bindAccountActions(nextPage);

    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session && session.user) {
      window.SRTLEAuth.saveDeviceAccount(session.user);
      await showSignedInView(session.user, nextPage, false);
    }

    supabaseClient.auth.onAuthStateChange(async (event, updatedSession) => {
      if (event === "SIGNED_OUT") {
        document.getElementById("account-card").hidden = true;
        document.getElementById("auth-card").hidden = false;
      } else if (updatedSession && updatedSession.user && event === "SIGNED_IN") {
        window.SRTLEAuth.saveDeviceAccount(updatedSession.user);
      }
    });
  });

  function initTheme() {
    const themeToggle = document.getElementById("theme-toggle");
    if (!themeToggle) return;
    themeToggle.addEventListener("click", () => {
      const meta = document.querySelector('meta[name="color-scheme"]');
      const current = meta.content;
      const systemIsDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      const effectiveDark = current === "dark" || (current === "light dark" && systemIsDark);
      const next = effectiveDark ? "light" : "dark";
      meta.content = next;
      localStorage.setItem("color-scheme", next);
    });
  }

  function initPasswordToggles() {
    const pairs = [
      ["toggle-signin-password", "signin-password"],
      ["toggle-signup-password", "signup-password"]
    ];
    pairs.forEach(([btnId, inputId]) => {
      const btn = document.getElementById(btnId);
      const input = document.getElementById(inputId);
      if (!btn || !input) return;
      btn.addEventListener("click", () => {
        const revealing = input.type === "password";
        input.type = revealing ? "text" : "password";
        btn.setAttribute("aria-pressed", revealing ? "true" : "false");
        btn.setAttribute("aria-label", revealing ? "إخفاء كلمة المرور" : "إظهار كلمة المرور");
        btn.textContent = revealing ? "إخفاء" : "إظهار";
      });
    });
  }

  function activateTab(mode) {
    const tabs = {
      signin: { btn: document.getElementById("tab-signin"), form: document.getElementById("signin-form") },
      signup: { btn: document.getElementById("tab-signup"), form: document.getElementById("signup-form") },
      reset: { btn: document.getElementById("tab-reset"), form: document.getElementById("reset-form") }
    };
    Object.entries(tabs).forEach(([key, pair]) => {
      const active = key === mode;
      pair.btn.classList.toggle("active", active);
      pair.btn.setAttribute("aria-selected", active ? "true" : "false");
      pair.form.hidden = !active;
    });
    clearStatus("login-status");
  }

  function initTabs() {
    document.getElementById("tab-signin").addEventListener("click", () => activateTab("signin"));
    document.getElementById("tab-signup").addEventListener("click", () => activateTab("signup"));
    document.getElementById("tab-reset").addEventListener("click", () => activateTab("reset"));
  }

  function initRememberCheckboxes() {
    const saved = window.SRTLEAuth.getRememberDevice();
    ["remember-device-signin", "remember-device-signup", "account-remember-toggle"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.checked = saved;
    });

    const accountToggle = document.getElementById("account-remember-toggle");
    if (accountToggle) {
      accountToggle.addEventListener("change", () => {
        window.SRTLEAuth.setRememberDevice(accountToggle.checked);
        showStatus(
          "account-status",
          accountToggle.checked
            ? "✅ تم تفعيل حفظ الجهاز: ستبقى مسجّلاً تلقائياً عند العودة."
            : "ℹ️ تم ضبط الجلسة لتنتهي عند إغلاق المتصفح.",
          "is-info"
        );
      });
    }
  }

  function clearStatus(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.className = "login-status-box";
    el.textContent = "";
  }

  function showStatus(id, message, typeClass) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = message;
    el.className = `login-status-box ${typeClass}`;
  }

  function translateAuthError(err) {
    const msg = (err && err.message ? err.message : "").toLowerCase();
    if (msg.includes("invalid login credentials")) return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
    if (msg.includes("already registered")) return "هذا البريد الإلكتروني مسجّل بالفعل. جرّب تسجيل الدخول.";
    if (msg.includes("password should be at least")) return "كلمة المرور يجب أن تكون 6 أحرف على الأقل.";
    if (msg.includes("rate limit")) return "تم إرسال عدة طلبات متتالية، يرجى الانتظار قليلاً ثم المحاولة.";
    return (err && err.message) || "حدث خطأ غير متوقع أثناء المصادقة.";
  }

  function validateFormControls(form) {
    const controls = Array.from(form.querySelectorAll("input[required], input[minlength]"));
    for (const input of controls) {
      input.setCustomValidity("");
      if (!input.checkValidity()) {
        if (input.validity.valueMissing) {
          input.setCustomValidity("هذا الحقل مطلوب.");
        } else if (input.validity.typeMismatch && input.type === "email") {
          input.setCustomValidity("يرجى إدخال بريد إلكتروني صحيح.");
        } else if (input.validity.tooShort) {
          input.setCustomValidity(`يجب ألا يقل الإدخال عن ${input.minLength} أحرف.`);
        }
        input.setAttribute("aria-invalid", "true");
        showStatus("login-status", input.validationMessage || "يرجى مراجعة الحقول المطلوبة.", "is-error");
        input.focus();
        return false;
      }
      input.removeAttribute("aria-invalid");
    }
    return true;
  }

  function attachLiveValidationReset(form) {
    form.querySelectorAll("input").forEach((input) => {
      input.addEventListener("input", () => {
        input.setCustomValidity("");
        input.removeAttribute("aria-invalid");
      });
    });
  }

  function bindAuthForms(nextPage) {
    const signinForm = document.getElementById("signin-form");
    const signupForm = document.getElementById("signup-form");
    const resetForm = document.getElementById("reset-form");

    attachLiveValidationReset(signinForm);
    attachLiveValidationReset(signupForm);
    attachLiveValidationReset(resetForm);

    signinForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearStatus("login-status");
      if (!validateFormControls(signinForm)) return;

      const email = document.getElementById("signin-email").value.trim();
      const password = document.getElementById("signin-password").value;
      const remember = document.getElementById("remember-device-signin").checked;
      window.SRTLEAuth.setRememberDevice(remember);

      const btn = document.getElementById("btn-signin-submit");
      btn.disabled = true;
      btn.textContent = "جاري تسجيل الدخول...";

      try {
        const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
        if (error) throw error;
        window.SRTLEAuth.saveDeviceAccount(data.user);
        await syncLocalAndCloudProgress(data.user);
        await showSignedInView(data.user, nextPage, true);
      } catch (err) {
        showStatus("login-status", translateAuthError(err), "is-error");
      } finally {
        btn.disabled = false;
        btn.textContent = "تسجيل الدخول وحفظ التقدم";
      }
    });

    signupForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearStatus("login-status");
      if (!validateFormControls(signupForm)) return;

      const fullName = document.getElementById("signup-name").value.trim();
      const email = document.getElementById("signup-email").value.trim();
      const password = document.getElementById("signup-password").value;
      const remember = document.getElementById("remember-device-signup").checked;
      window.SRTLEAuth.setRememberDevice(remember);

      const btn = document.getElementById("btn-signup-submit");
      btn.disabled = true;
      btn.textContent = "جاري إنشاء الحساب...";

      try {
        const { data, error } = await supabaseClient.auth.signUp({
          email,
          password,
          options: {
            data: fullName ? { full_name: fullName } : {}
          }
        });
        if (error) throw error;

        if (data && data.session && data.user) {
          if (fullName) {
            await supabaseClient.from("profiles").upsert({
              id: data.user.id,
              email: data.user.email,
              full_name: fullName,
              updated_at: new Date().toISOString()
            });
          }
          window.SRTLEAuth.saveDeviceAccount(data.user);
          await syncLocalAndCloudProgress(data.user);
          await showSignedInView(data.user, nextPage, true);
        } else {
          showStatus(
            "login-status",
            "تم إنشاء الحساب! يرجى تأكيد البريد الإلكتروني ثم تسجيل الدخول.",
            "is-success"
          );
        }
      } catch (err) {
        showStatus("login-status", translateAuthError(err), "is-error");
      } finally {
        btn.disabled = false;
        btn.textContent = "إنشاء حساب وحفظ التقدم";
      }
    });

    resetForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearStatus("login-status");
      if (!validateFormControls(resetForm)) return;

      const email = document.getElementById("reset-email").value.trim();
      const btn = document.getElementById("btn-reset-submit");
      btn.disabled = true;
      btn.textContent = "جاري الإرسال...";

      try {
        const redirectTo = `${window.location.origin}/login.html`;
        const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo });
        if (error) throw error;
        showStatus(
          "login-status",
          "✅ تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.",
          "is-success"
        );
      } catch (err) {
        showStatus("login-status", translateAuthError(err), "is-error");
      } finally {
        btn.disabled = false;
        btn.textContent = "إرسال رابط استعادة كلمة المرور";
      }
    });
  }

  async function syncLocalAndCloudProgress(user) {
    if (!supabaseClient || !user) return;

    // 1. Sync Mock 6th Edition progress
    try {
      const hasGuestMock6 = localStorage.getItem("mock6-has-guest-progress") === "1";
      const localMock6Raw = localStorage.getItem("mock6-progress");
      const localMock6 = localMock6Raw ? JSON.parse(localMock6Raw) : {};

      const { data: cloudMock6Row } = await supabaseClient
        .from("mock6_user_progress")
        .select("progress_data")
        .eq("user_id", user.id)
        .maybeSingle();

      const cloudMock6 = (cloudMock6Row && cloudMock6Row.progress_data) || {};
      const shouldMergeLocal = hasGuestMock6 || Object.keys(cloudMock6).length === 0;
      const finalMock6 = shouldMergeLocal
        ? window.SRTLEAuth.mergeChapterProgressMaps(localMock6, cloudMock6)
        : cloudMock6;

      localStorage.setItem("mock6-progress", JSON.stringify(finalMock6));
      localStorage.removeItem("mock6-has-guest-progress");

      if (Object.keys(finalMock6).length > 0 && shouldMergeLocal) {
        await supabaseClient.from("mock6_user_progress").upsert({
          user_id: user.id,
          progress_data: finalMock6,
          updated_at: new Date().toISOString()
        });
      }
    } catch (e) {
      console.warn("Mock6 sync warning:", e);
    }

    // 2. Sync SRTLE progress
    try {
      const hasGuestSrtle = localStorage.getItem("srtle-has-guest-progress") === "1";
      const localSrtleRaw = localStorage.getItem("srtle-practice-progress");
      const localSrtle = localSrtleRaw ? JSON.parse(localSrtleRaw) : {};

      const { data: cloudSrtleRow } = await supabaseClient
        .from("user_progress")
        .select("practice_progress, last_exam_score")
        .eq("user_id", user.id)
        .maybeSingle();

      const cloudSrtle = (cloudSrtleRow && cloudSrtleRow.practice_progress) || {};
      const shouldMergeSrtle = hasGuestSrtle || Object.keys(cloudSrtle).length === 0;
      const finalSrtle = shouldMergeSrtle
        ? window.SRTLEAuth.mergeChapterProgressMaps(localSrtle, cloudSrtle)
        : cloudSrtle;

      localStorage.setItem("srtle-practice-progress", JSON.stringify(finalSrtle));
      localStorage.removeItem("srtle-has-guest-progress");

      if (Object.keys(finalSrtle).length > 0 && shouldMergeSrtle) {
        await supabaseClient.from("user_progress").upsert({
          user_id: user.id,
          practice_progress: finalSrtle,
          updated_at: new Date().toISOString()
        });
      }
    } catch (e) {
      console.warn("SRTLE sync warning:", e);
    }
  }

  function countSolvedQuestions(progressMap) {
    if (!progressMap || typeof progressMap !== "object") return 0;
    let total = 0;
    Object.values(progressMap).forEach((ch) => {
      if (ch && ch.answered) total += Object.keys(ch.answered).length;
    });
    return total;
  }

  async function refreshAccountStats(user) {
    let srtleCount = 0;
    let mock6Count = 0;
    let stepCount = 0;

    try {
      const srtleLocal = JSON.parse(localStorage.getItem("srtle-practice-progress") || "{}");
      srtleCount = countSolvedQuestions(srtleLocal);
    } catch (_) {}

    try {
      const mock6Local = JSON.parse(localStorage.getItem("mock6-progress") || "{}");
      mock6Count = countSolvedQuestions(mock6Local);
    } catch (_) {}

    if (supabaseClient && user) {
      try {
        const [{ data: mock6Row }, { data: srtleRow }, { count: stepCnt }] = await Promise.all([
          supabaseClient.from("mock6_user_progress").select("progress_data").eq("user_id", user.id).maybeSingle(),
          supabaseClient.from("user_progress").select("practice_progress").eq("user_id", user.id).maybeSingle(),
          supabaseClient.from("step_user_progress").select("id", { count: "exact", head: true }).eq("user_id", user.id)
        ]);
        if (mock6Row && mock6Row.progress_data) {
          mock6Count = countSolvedQuestions(mock6Row.progress_data);
          localStorage.setItem("mock6-progress", JSON.stringify(mock6Row.progress_data));
        }
        if (srtleRow && srtleRow.practice_progress) {
          srtleCount = countSolvedQuestions(srtleRow.practice_progress);
        }
        if (typeof stepCnt === "number") stepCount = stepCnt;
      } catch (e) {
        console.warn("Stats load warning:", e);
      }
    }

    document.getElementById("stat-srtle-count").textContent = `${srtleCount} سؤال`;
    document.getElementById("stat-mock6-count").textContent = `${mock6Count} سؤال`;
    document.getElementById("stat-step-count").textContent = `${stepCount} سؤال`;
  }

  async function showSignedInView(user, nextPage, redirectIfNext) {
    document.getElementById("auth-card").hidden = true;
    document.getElementById("account-card").hidden = false;

    const fullName = user.user_metadata && user.user_metadata.full_name;
    document.getElementById("account-identity-line").textContent = fullName
      ? `${fullName} (${user.email}) — الجلسة محفوظة على هذا الجهاز`
      : `${user.email} — الجلسة محفوظة على هذا الجهاز`;

    await refreshAccountStats(user);

    const hasExplicitNext = new URLSearchParams(window.location.search).has("next");
    if (redirectIfNext && hasExplicitNext) {
      showStatus(
        "account-status",
        "✅ تم تسجيل الدخول ومزامنة تقدمك! جاري تحويلك الآن...",
        "is-success"
      );
      setTimeout(() => {
        window.location.href = nextPage;
      }, 750);
    }
  }

  function bindAccountActions() {
    const syncBtn = document.getElementById("btn-sync-now");
    const logoutBtn = document.getElementById("btn-account-logout");

    syncBtn.addEventListener("click", async () => {
      syncBtn.disabled = true;
      syncBtn.textContent = "جاري المزامنة...";
      try {
        const { data: { user } } = await supabaseClient.auth.getUser();
        if (user) {
          await syncLocalAndCloudProgress(user);
          await refreshAccountStats(user);
          showStatus("account-status", "✅ تمت المزامنة السحابية وتحديث الإحصائيات بنجاح!", "is-success");
        }
      } catch (_) {
        showStatus("account-status", "تعذر إتمام المزامنة، يرجى المحاولة مجدداً.", "is-error");
      } finally {
        syncBtn.disabled = false;
        syncBtn.textContent = "🔄 مزامنة التقدم الآن";
      }
    });

    logoutBtn.addEventListener("click", async () => {
      const confirmed = await window.SRTLEAuth.confirmDialog({
        title: "تسجيل الخروج",
        message: "هل تريد تسجيل الخروج من هذا الجهاز؟ سيبقى تقدمك محفوظاً في حسابك السحابي عند تسجيل الدخول لاحقاً.",
        confirmText: "نعم، تسجيل الخروج",
        cancelText: "إلغاء",
        danger: true
      });
      if (!confirmed) return;
      await supabaseClient.auth.signOut();
      showStatus("login-status", "تم تسجيل الخروج. يمكنك الدخول مجدداً في أي وقت.", "is-info");
    });
  }
})();
