(function () {
  "use strict";

  const GAS_WEBAPP_URL = "https://script.google.com/macros/s/AKfycbwie9M98yE6QgfaLq5u7cYVL_oCKdWv48sJfLqkZVj6kGllqiHpRuwxJECApGdMT1E38w/exec";
  const TURNSTILE_SITE_KEY = "0x4AAAAAAG44nsyreszdnacm";
  const DEFAULT_BIRTH_DATE = "1995-01-01";
  const GAS_FETCH_TIMEOUT_MS = 12000;
  const PLANS_MANIFEST_URL = "assets/plans/manifest.json";
  const DATA_VERSION = "2027.1";
  const TURNSTILE_SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileApiLoad";
  const TURNSTILE_LOAD_TIMEOUT_MS = 8000;
  const BOOKING_COOLDOWN_MS = 10000;
  const IG_ACCOUNT_PATTERN = /^[A-Za-z0-9._]{1,30}$/;
  const PLAN1_ALLOWED_TOPICS = [
    "職涯發展&轉職時機",
    "感情關係&婚姻規劃",
    "財運規劃&正偏財走向"
  ];

  // 跨年擴充設定：未來切換流年只需調整此物件與對應資料檔
  const ANNUAL_CONFIG = {
    year: 2027,
    yearLabel: "2027 丁未年",
    lifeBranchIndex: 7, // 未宮
    oppBranchIndex: 1,  // 丑宮
    sihuaTargets: [
      { key: "太陰化祿", star: "太陰" },
      { key: "天同化權", star: "天同" },
      { key: "天機化科", star: "天機" },
      { key: "巨門化忌", star: "巨門" }
    ]
  };

  const SIHUA_CLASS_MAP = {
    "祿": "sihua-lu",
    "權": "sihua-quan",
    "科": "sihua-ke",
    "忌": "sihua-ji"
  };

  // 參數配置列時辰索引 → 預約表單 1-5 選項值對應
  const HOUR_INDEX_TO_BOOKING_VALUE = {
    0: "早子時（00:00 - 00:59）",
    1: "丑時（01:00 - 02:59）",
    2: "寅時（03:00 - 04:59）",
    3: "卯時（05:00 - 06:59）",
    4: "辰時（07:00 - 08:59）",
    5: "巳時（09:00 - 10:59）",
    6: "午時（11:00 - 12:59）",
    7: "未時（13:00 - 14:59）",
    8: "申時（15:00 - 16:59）",
    9: "酉時（17:00 - 18:59）",
    10: "戌時（19:00 - 20:59）",
    11: "亥時（21:00 - 22:59）",
    12: "晚子時（23:00 - 23:59）"
  };

  let natalData = null;
  let wei2027Data = null;
  let sihua2027Data = null;
  let dataLoadPromise = null;
  let plansLoadPromise = null;

  let currentChartData = null;
  let currentTurnstileToken = "";
  let turnstileWidgetId = null;
  let turnstileLoadTimer = null;
  let currentScrollAnimId = null;
  let toastTimer = null;
  let lastFocusedBeforeModal = null;
  let privacyModalIsOpen = false;
  let lightboxIsOpen = false;
  let lastFocusedBeforeLightbox = null;
  let lightboxActiveIdx = 0;
  let lightboxSyncCallback = null;
  let bodyScrollLockCount = 0;
  let bodyLockedScrollY = 0;
  let lastMultiTouchTime = 0;
  let lastChartAvailableWidth = 0;
  let lastChartAppliedHeight = 0;
  let lastChartAppliedScale = 0;
  let hasUserChartInteraction = false;
  let hasSubmittedChart = false;
  let hasClickedFortuneUnlock = false;
  let manualChartSubmitCount = 0;

  let isSubmittingBooking = false;
  let lastBookingSubmitAt = 0;
  let lastBookingCode = "";
  let copyMsgTimer = null;
  const bookingDirty = {
    name: false,
    gender: false,
    birthDate: false,
    birthHour: false
  };

  function trackEvent(eventName, options) {
    try {
      if (window.StarAnalytics && typeof window.StarAnalytics.track === "function") {
        window.StarAnalytics.track(eventName, options || {});
      }
    } catch (e) {}
  }

  function getBookingPlanCode(planValue) {
    const val = String(planValue || "").trim();
    if (!val) return "none";
    if (val.indexOf("方案一") === 0) return "plan1";
    if (val.indexOf("方案二") === 0) return "plan2";
    if (val.indexOf("方案三") === 0) return "plan3";
    return "other";
  }

  function isTurnstileConfigured() {
    return (
      typeof TURNSTILE_SITE_KEY === "string" &&
      TURNSTILE_SITE_KEY.trim() !== "" &&
      TURNSTILE_SITE_KEY !== "YOUR_TURNSTILE_SITE_KEY"
    );
  }

  function isLocalFileProtocol() {
    return window.location.protocol === "file:";
  }

  function isLocalPreviewMode() {
    return isLocalFileProtocol() || !isTurnstileConfigured();
  }

  function prefersReducedMotion() {
    return Boolean(
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function lockBodyScroll() {
    if (bodyScrollLockCount === 0) {
      bodyLockedScrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
      document.body.style.setProperty("--scroll-lock-y", `${bodyLockedScrollY}px`);
      document.documentElement.classList.add("scroll-locked");
      document.body.classList.add("scroll-locked");
    }
    bodyScrollLockCount += 1;
  }

  function unlockBodyScroll() {
    if (bodyScrollLockCount <= 0) return;
    bodyScrollLockCount -= 1;
    if (bodyScrollLockCount === 0) {
      const restoreY = bodyLockedScrollY;
      document.documentElement.classList.remove("scroll-locked");
      document.body.classList.remove("scroll-locked");
      document.body.style.removeProperty("--scroll-lock-y");
      window.scrollTo(0, restoreY);
    }
  }

  function getFocusableElements(container) {
    if (!container) return [];
    const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.prototype.slice.call(container.querySelectorAll(selector)).filter((el) => {
      const style = window.getComputedStyle(el);
      return style.display !== "none" && style.visibility !== "hidden" && el.getClientRects().length > 0;
    });
  }

  function handleDialogTabTrap(ev, dialogEl) {
    if (ev.key !== "Tab" || !dialogEl) return;
    const focusables = getFocusableElements(dialogEl);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (ev.shiftKey) {
      if (document.activeElement === first || !dialogEl.contains(document.activeElement)) {
        ev.preventDefault();
        last.focus();
      }
    } else if (document.activeElement === last || !dialogEl.contains(document.activeElement)) {
      ev.preventDefault();
      first.focus();
    }
  }

  function normalizeIgAccount(rawValue) {
    let s = String(rawValue || "").trim();
    if (!s) return "";
    // 若使用者貼上 Instagram 網址，自動萃取帳號部分
    const urlMatch = s.match(/(?:https?:\/\/)?(?:www\.)?(?:instagram\.com|instagr\.am|ig\.me\/m)\/([^/?#\s]+)/i);
    if (urlMatch && urlMatch[1]) {
      s = urlMatch[1];
    }
    s = s.replace(/^@+/, "").trim();
    return s;
  }

  function showToast(message) {
    const toastEl = document.getElementById("copyToast");
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("show");
    }, 2600);
  }

  function showFormError(message) {
    const errEl = document.getElementById("formErrorNotice");
    if (errEl) {
      errEl.textContent = message;
      errEl.style.display = "block";
    }
    showToast(message);
  }

  function hideFormError() {
    const errEl = document.getElementById("formErrorNotice");
    if (errEl) {
      errEl.textContent = "";
      errEl.style.display = "none";
    }
  }

  function showBookingError(message) {
    const errEl = document.getElementById("bookingErrorNotice");
    if (errEl) {
      errEl.textContent = message;
      errEl.style.display = "block";
    }
    showToast(message);
  }

  function hideBookingError() {
    const errEl = document.getElementById("bookingErrorNotice");
    if (errEl) {
      errEl.textContent = "";
      errEl.style.display = "none";
    }
  }

  /* ==================== Cloudflare Turnstile（已遷移至預約表單） ==================== */
  function setTurnstileHint(message) {
    const hintEl = document.getElementById("turnstileHint");
    if (!hintEl) return;
    if (message) {
      hintEl.textContent = message;
      hintEl.style.display = "block";
    } else {
      hintEl.textContent = "";
      hintEl.style.display = "none";
    }
  }

  function setTurnstileRetryVisible(show) {
    const retryBtn = document.getElementById("turnstileRetryBtn");
    if (!retryBtn) return;
    retryBtn.classList.toggle("is-hidden", !show);
  }

  function clearTurnstileLoadTimer() {
    if (turnstileLoadTimer !== null) {
      clearTimeout(turnstileLoadTimer);
      turnstileLoadTimer = null;
    }
  }

  function scheduleTurnstileLoadTimeout() {
    clearTurnstileLoadTimer();
    if (isLocalPreviewMode() || turnstileWidgetId !== null) return;
    turnstileLoadTimer = setTimeout(() => {
      turnstileLoadTimer = null;
      if (turnstileWidgetId === null) {
        setTurnstileHint("安全驗證元件載入逾時，請確認網路連線、暫時關閉廣告攔截外掛，或改用 Safari / Chrome 開啟；亦可直接私訊星續 IG 預約。");
        setTurnstileRetryVisible(true);
      }
    }, TURNSTILE_LOAD_TIMEOUT_MS);
  }

  function onTurnstileSuccess(token) {
    currentTurnstileToken = token || "";
    clearTurnstileLoadTimer();
    setTurnstileHint("");
    setTurnstileRetryVisible(false);
    hideBookingError();
  }

  function onTurnstileExpired() {
    currentTurnstileToken = "";
    setTurnstileHint("安全驗證已過期，請重新勾選驗證後再送出預約。");
    setTurnstileRetryVisible(false);
  }

  function onTurnstileError(errorCode) {
    currentTurnstileToken = "";
    clearTurnstileLoadTimer();
    console.error("[Turnstile] 安全驗證暫時無法完成。", errorCode || "");
    setTurnstileHint("安全驗證元件暫時無法完成，請點選下方重試或重新整理頁面後再試。");
    setTurnstileRetryVisible(true);
  }

  function renderTurnstileWidgetOnce() {
    if (turnstileWidgetId !== null) return;
    const wrap = document.getElementById("bookingTurnstileWrap");
    const container = document.getElementById("turnstileWidget");
    if (!container) return;

    // 本機 file:// 或未設定 Site Key 時靜默隱藏，不跳出誤導性連線錯誤
    if (isLocalPreviewMode()) {
      clearTurnstileLoadTimer();
      setTurnstileRetryVisible(false);
      if (wrap) wrap.classList.add("is-local-preview");
      return;
    }

    if (wrap) wrap.classList.remove("is-local-preview");

    if (window.turnstile && typeof window.turnstile.render === "function") {
      try {
        clearTurnstileLoadTimer();
        turnstileWidgetId = window.turnstile.render(container, {
          sitekey: TURNSTILE_SITE_KEY.trim(),
          action: "booking",
          theme: "light",
          language: "zh-tw",
          appearance: "always",
          callback: onTurnstileSuccess,
          "expired-callback": onTurnstileExpired,
          "error-callback": onTurnstileError
        });
        setTurnstileHint("");
        setTurnstileRetryVisible(false);
      } catch (err) {
        console.error("[Turnstile] 初始化失敗：", err);
        setTurnstileHint("安全驗證元件初始化失敗，請點選下方重試或稍後再試。");
        setTurnstileRetryVisible(true);
      }
      return;
    }

    setTurnstileHint("安全驗證載入中...");
    setTurnstileRetryVisible(false);
    scheduleTurnstileLoadTimeout();
  }

  function retryLoadTurnstile() {
    if (isLocalPreviewMode()) return;
    setTurnstileRetryVisible(false);
    if (turnstileWidgetId !== null) {
      resetTurnstileWidget();
      setTurnstileHint("");
      return;
    }
    if (window.turnstile && typeof window.turnstile.render === "function") {
      renderTurnstileWidgetOnce();
      return;
    }
    setTurnstileHint("正在重新載入安全驗證...");
    scheduleTurnstileLoadTimeout();
    const existing = document.querySelector('script[data-turnstile-retry="1"]');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
    const script = document.createElement("script");
    script.src = `${TURNSTILE_SCRIPT_SRC}&_r=${Date.now()}`;
    script.async = true;
    script.defer = true;
    script.dataset.turnstileRetry = "1";
    script.onerror = () => {
      clearTurnstileLoadTimer();
      setTurnstileHint("安全驗證元件無法連線，請確認網路、關閉廣告攔截外掛，或直接私訊星續 IG 預約。");
      setTurnstileRetryVisible(true);
    };
    document.head.appendChild(script);
  }

  window.onTurnstileApiLoad = function () {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", renderTurnstileWidgetOnce, { once: true });
    } else {
      renderTurnstileWidgetOnce();
    }
  };

  function getTurnstileToken() {
    if (currentTurnstileToken) {
      return currentTurnstileToken;
    }
    try {
      if (window.turnstile && typeof window.turnstile.getResponse === "function") {
        const resp = turnstileWidgetId !== null
          ? window.turnstile.getResponse(turnstileWidgetId)
          : window.turnstile.getResponse();
        if (resp) return resp;
      }
    } catch (e) {}
    const hiddenInput = document.querySelector('#bookingForm input[name="cf-turnstile-response"]');
    return hiddenInput ? hiddenInput.value.trim() : "";
  }

  function resetTurnstileWidget() {
    currentTurnstileToken = "";
    try {
      if (window.turnstile && typeof window.turnstile.reset === "function") {
        if (turnstileWidgetId !== null) {
          window.turnstile.reset(turnstileWidgetId);
        } else {
          window.turnstile.reset();
        }
      }
    } catch (e) {}
  }

  /* ==================== 命盤資料載入與純前端排盤渲染 ==================== */
  async function fetchJsonData(url, options) {
    const res = await fetch(url, options || undefined);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} loading ${url}`);
    }
    return res.json();
  }

  function ensureDatabasesLoaded() {
    if (natalData && wei2027Data && sihua2027Data) {
      return Promise.resolve(true);
    }
    if (dataLoadPromise) {
      return dataLoadPromise;
    }

    const v = encodeURIComponent(DATA_VERSION);
    dataLoadPromise = Promise.all([
      fetchJsonData(`data/natal-palace-456.json?v=${v}`),
      fetchJsonData(`data/wei-2027.json?v=${v}`),
      fetchJsonData(`data/sihua-2027.json?v=${v}`)
    ])
      .then(([natal, wei, sihua]) => {
        natalData = natal;
        wei2027Data = wei;
        sihua2027Data = sihua;
        return true;
      })
      .catch((err) => {
        console.error("[Data] 解析資料庫載入失敗：", err);
        dataLoadPromise = null;
        return false;
      });

    return dataLoadPromise;
  }

  function autoScaleChart(force) {
    const wrapper = document.getElementById("chartViewport");
    const scaler = document.getElementById("chartScaler");
    const grid = document.getElementById("chartGrid");
    if (!wrapper || !scaler || !grid) return;

    if (!force) {
      if (dpIsOpen || privacyModalIsOpen || lightboxIsOpen) return;
      if (window.visualViewport && Math.abs(window.visualViewport.scale - 1) > 0.02) {
        return;
      }
    }

    const availableWidth = wrapper.clientWidth;
    if (!availableWidth) return;
    if (!force && lastChartAvailableWidth > 0 && Math.abs(availableWidth - lastChartAvailableWidth) < 1) {
      return;
    }
    lastChartAvailableWidth = availableWidth;

    const baseWidth = grid.offsetWidth || 740;
    const baseHeight = grid.offsetHeight || 740;

    const scale = Math.min(1, availableWidth / baseWidth);
    if (force || Math.abs(scale - lastChartAppliedScale) > 0.0005) {
      lastChartAppliedScale = scale;
      scaler.style.transform = `scale(${scale})`;
    }
    const targetHeight = Math.ceil(baseHeight * scale);
    if (force || targetHeight !== lastChartAppliedHeight) {
      lastChartAppliedHeight = targetHeight;
      wrapper.style.height = `${targetHeight}px`;
    }
  }

  function createSihuaTagElement(sihuaLabel) {
    const cls = SIHUA_CLASS_MAP[sihuaLabel];
    if (!cls) return null;
    const span = document.createElement("span");
    span.className = `sihua-tag ${cls}`;
    span.textContent = sihuaLabel;
    return span;
  }

  function renderChart(chart) {
    currentChartData = chart;
    const grid = document.getElementById("chartGrid");
    if (!grid) return;

    grid.querySelectorAll(".palace-card").forEach((c) => c.remove());

    const rawName = document.getElementById("userName")
      ? document.getElementById("userName").value.trim()
      : "";
    const genderSelect = document.getElementById("gender");
    const genderLabel = genderSelect && genderSelect.selectedIndex >= 0
      ? genderSelect.options[genderSelect.selectedIndex].text
      : (chart.meta.gender.includes("男") ? "男" : "女");
    const solarDateStr = chart.meta.solarDate
      || (document.getElementById("solarDate") ? document.getElementById("solarDate").value : "-");
    const hourSelect = document.getElementById("hourBranch");
    const hourLabel = hourSelect && hourSelect.selectedIndex >= 0
      ? hourSelect.options[hourSelect.selectedIndex].text.replace(/\s*\(/, "(").replace(/\s*-\s*/, "-")
      : `${chart.meta.hourBranch}時`;

    const hallUserName = document.getElementById("hallUserName");
    const hallGender = document.getElementById("hallGender");
    const hallSolarDate = document.getElementById("hallSolarDate");
    const hallHourBranch = document.getElementById("hallHourBranch");
    if (hallUserName) hallUserName.textContent = rawName || "未填寫";
    if (hallGender) hallGender.textContent = genderLabel || "-";
    if (hallSolarDate) hallSolarDate.textContent = solarDateStr || "-";
    if (hallHourBranch) hallHourBranch.textContent = hourLabel;

    const { nominalAge, flowYearByBranch } = window.ZiWeiCore.getCurrentDynamicTagsContext(chart);
    const fragment = document.createDocumentFragment();

    chart.palaces.forEach((p) => {
      const pos = window.ZiWeiCore.GRID_POSITIONS[p.branchIndex];
      const card = document.createElement("div");
      card.className = "palace-card";
      card.style.gridColumn = pos.col;
      card.style.gridRow = pos.row;
      card.id = `palace-${p.branchIndex}`;
      card.dataset.branchIdx = String(p.branchIndex);
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.setAttribute("aria-label", `檢視${p.name}`);

      const headerDiv = document.createElement("div");
      headerDiv.className = "palace-header";
      const titleWrap = document.createElement("div");
      titleWrap.className = "palace-title-wrap";
      if (p.isBody) {
        const mark = document.createElement("span");
        mark.className = "palace-body-mark";
        mark.textContent = "★";
        titleWrap.appendChild(mark);
      }
      const nameSpan = document.createElement("span");
      nameSpan.className = "palace-name";
      nameSpan.textContent = p.name;
      titleWrap.appendChild(nameSpan);

      const subtitleSpan = document.createElement("span");
      subtitleSpan.className = "palace-subtitle";
      subtitleSpan.textContent = window.ZiWeiCore.PALACE_SUBTITLE_MAP[p.name] || "";

      headerDiv.appendChild(titleWrap);
      headerDiv.appendChild(subtitleSpan);

      const starsDiv = document.createElement("div");
      starsDiv.className = "stars-container";

      p.majorStars.forEach((starName) => {
        const bLevel = window.ZiWeiCore.BRIGHTNESS_MAP[starName]
          ? window.ZiWeiCore.BRIGHTNESS_MAP[starName][p.branchIndex]
          : "";
        const bSymbol = window.ZiWeiCore.BRIGHTNESS_SYMBOL_MAP[bLevel] || bLevel;
        const badge = document.createElement("span");
        badge.className = "star-badge star-major";
        badge.appendChild(document.createTextNode(starName));

        const brightSpan = document.createElement("span");
        brightSpan.className = "star-brightness";
        brightSpan.title = bLevel;
        brightSpan.textContent = bSymbol;
        badge.appendChild(brightSpan);

        const sihuaEl = createSihuaTagElement(chart.meta.sihua[starName]);
        if (sihuaEl) badge.appendChild(sihuaEl);
        starsDiv.appendChild(badge);
      });

      p.minorStars.forEach((starName) => {
        const badge = document.createElement("span");
        badge.className = "star-badge star-minor-good";
        badge.appendChild(document.createTextNode(starName));
        const sihuaEl = createSihuaTagElement(chart.meta.sihua[starName]);
        if (sihuaEl) badge.appendChild(sihuaEl);
        starsDiv.appendChild(badge);
      });

      p.shaStars.forEach((starName) => {
        const badge = document.createElement("span");
        badge.className = "star-badge star-minor-bad";
        badge.textContent = starName;
        starsDiv.appendChild(badge);
      });

      const footerDiv = document.createElement("div");
      footerDiv.className = "palace-footer";

      const footerTop = document.createElement("div");
      footerTop.className = "palace-footer-top";
      const limitsSpan = document.createElement("span");
      limitsSpan.className = "limits-info";
      limitsSpan.textContent = `十年大運 ${p.decadalRange}`;
      const sbSpan = document.createElement("span");
      sbSpan.className = "palace-stem-branch";
      sbSpan.textContent = `${p.stem}${p.branch}`;
      footerTop.appendChild(limitsSpan);
      footerTop.appendChild(sbSpan);

      const tagsRow = document.createElement("div");
      tagsRow.className = "palace-tags-row";
      if (nominalAge >= p.decadalStart && nominalAge <= p.decadalEnd) {
        const decTag = document.createElement("span");
        decTag.className = "status-tag tag-decadal-now";
        decTag.textContent = "目前十年大運";
        tagsRow.appendChild(decTag);
      }
      const flowTags = flowYearByBranch[p.branchIndex] || [];
      flowTags.forEach((tagText) => {
        const flowTag = document.createElement("span");
        flowTag.className = "status-tag tag-flow-year";
        flowTag.textContent = tagText;
        tagsRow.appendChild(flowTag);
      });

      footerDiv.appendChild(footerTop);
      footerDiv.appendChild(tagsRow);

      card.appendChild(headerDiv);
      card.appendChild(starsDiv);
      card.appendChild(footerDiv);
      fragment.appendChild(card);
    });

    grid.appendChild(fragment);
    autoScaleChart(true);
    inspectPalace(chart.posMing);
    if (hasSubmittedChart) {
      renderAnnualFortune(chart);
    }
  }

  function renderPalaceCenterSummary(palaceName) {
    if (!currentChartData) return;
    const summaryTitleEl = document.getElementById("centerSummaryTitle");
    const summaryBodyEl = document.getElementById("centerSummaryBody");
    const emptyNoticeEl = document.getElementById("centerEmptyNotice");
    if (!summaryTitleEl || !summaryBodyEl) return;

    const subtitle = window.ZiWeiCore.PALACE_SUBTITLE_MAP[palaceName]
      ? `‧${window.ZiWeiCore.PALACE_SUBTITLE_MAP[palaceName]}`
      : "";
    const resolved = window.ZiWeiCore.resolveNatalPalaceCopy(
      currentChartData,
      palaceName,
      natalData
    );

    summaryTitleEl.textContent = `【${palaceName}${subtitle}】`;
    if (emptyNoticeEl) {
      if (resolved.isEmpty) {
        emptyNoticeEl.textContent = `本宮無主星，借對宮【${resolved.borrowedLabel}】參看`;
        emptyNoticeEl.style.display = "block";
      } else {
        emptyNoticeEl.style.display = "none";
      }
    }
    summaryBodyEl.textContent = resolved.text;
  }

  function inspectPalace(targetBranchIdx, userTriggerSource) {
    if (!currentChartData) return;
    const targetCard = document.getElementById(`palace-${targetBranchIdx}`);
    const wasAlreadySelected = Boolean(targetCard && targetCard.classList.contains("active-selected"));

    document.querySelectorAll(".palace-card").forEach((c) => {
      c.classList.remove("active-selected");
    });

    if (targetCard) {
      targetCard.classList.add("active-selected");
    }

    const pCurrent = currentChartData.palaces[targetBranchIdx];
    renderPalaceCenterSummary(pCurrent.name);

    if (userTriggerSource && !wasAlreadySelected && pCurrent && pCurrent.name) {
      trackEvent("click_palace_card", {
        hasSubmittedChart: hasSubmittedChart,
        detail: pCurrent.name,
        meta: `via=${userTriggerSource}`
      });
    }
  }

  function unlockAnnualFortune() {
    const sectionEl = document.getElementById("fortune2027Section");
    const gateEl = document.getElementById("fortune2027Gate");
    const contentEl = document.getElementById("fortune2027Content");
    if (sectionEl) sectionEl.classList.remove("is-locked");
    if (gateEl) gateEl.hidden = true;
    if (contentEl) contentEl.hidden = false;
  }

  function renderAnnualFortune(chart) {
    if (!chart || !chart.palaces || !wei2027Data || !sihua2027Data) return;

    const weiP = chart.palaces[ANNUAL_CONFIG.lifeBranchIndex];
    const chouP = chart.palaces[ANNUAL_CONFIG.oppBranchIndex];
    const isWeiEmpty = weiP.majorStars.length === 0;

    let weiKey = "";
    const emptyNoticeEl = document.getElementById("wei2027EmptyNotice");
    if (isWeiEmpty) {
      const chouCombo = window.ZiWeiCore.matchComboKey(chouP.majorStars, natalData) || "天同巨門";
      weiKey = `空宮|${chouCombo}`;
      if (emptyNoticeEl) {
        emptyNoticeEl.textContent = `未宮無主星，借對宮丑宮【${chouP.majorStars.join("、")}】參看`;
        emptyNoticeEl.style.display = "block";
      }
    } else {
      weiKey = window.ZiWeiCore.matchComboKey(weiP.majorStars, natalData) || "天機";
      if (emptyNoticeEl) {
        emptyNoticeEl.style.display = "none";
      }
    }

    const weiInfo = wei2027Data[weiKey] || wei2027Data["天機"];
    const titleEl = document.getElementById("wei2027Title");
    const bodyEl = document.getElementById("wei2027Body");
    if (titleEl && weiInfo) titleEl.textContent = weiInfo.title;
    if (bodyEl && weiInfo) bodyEl.textContent = weiInfo.fortune;

    const cNameEl = document.getElementById("crystal2027Name");
    const cTagEl = document.getElementById("crystal2027Tag");
    const cDescEl = document.getElementById("crystal2027Desc");
    if (weiInfo && weiInfo.crystal) {
      if (cNameEl) cNameEl.textContent = `推薦搭配：${weiInfo.crystal.name}`;
      if (cTagEl) cTagEl.textContent = weiInfo.crystal.tag;
      if (cDescEl) cDescEl.textContent = weiInfo.crystal.desc;
    }

    const gridEl = document.getElementById("sihua2027Grid");
    if (gridEl) {
      gridEl.textContent = "";
      const frag = document.createDocumentFragment();
      ANNUAL_CONFIG.sihuaTargets.forEach((item) => {
        const pFound = chart.palaces.find(
          (p) => p.majorStars.includes(item.star) || p.minorStars.includes(item.star)
        ) || chart.palaces[ANNUAL_CONFIG.lifeBranchIndex];
        const flowOffset = (ANNUAL_CONFIG.lifeBranchIndex - pFound.branchIndex + 12) % 12;
        const flowPalaceName = window.ZiWeiCore.PALACE_NAMES[flowOffset];
        const natalPalaceName = pFound.name;
        const sData = sihua2027Data[item.key];
        if (!sData) return;

        const copy = (sData.palaces && sData.palaces[flowPalaceName])
          ? sData.palaces[flowPalaceName]
          : "";

        const card = document.createElement("div");
        card.className = "sihua-2027-card";

        const head = document.createElement("div");
        head.className = "sihua-2027-card-head";

        const starTag = document.createElement("span");
        starTag.className = "sihua-2027-star";
        starTag.style.background = sData.color;
        starTag.textContent = item.key;

        const palaceTag = document.createElement("span");
        palaceTag.className = "sihua-2027-palace";
        palaceTag.textContent = `${ANNUAL_CONFIG.year} 流年【${flowPalaceName}】（本命${natalPalaceName}）`;

        head.appendChild(starTag);
        head.appendChild(palaceTag);

        const badgeDiv = document.createElement("div");
        badgeDiv.className = "sihua-2027-badge";
        badgeDiv.textContent = sData.badge;

        const descDiv = document.createElement("div");
        descDiv.className = "sihua-2027-desc";
        descDiv.textContent = copy;

        card.appendChild(head);
        card.appendChild(badgeDiv);
        card.appendChild(descDiv);
        frag.appendChild(card);
      });
      gridEl.appendChild(frag);
    }
  }

  async function generateChart(isManual) {
    let reportChartClick = null;
    if (isManual) {
      manualChartSubmitCount += 1;
      const submitSeq = manualChartSubmitCount;
      const fromUnlock = hasClickedFortuneUnlock ? 1 : 0;
      reportChartClick = (resultCode, submittedFlag) => {
        trackEvent("click_submit_chart", {
          hasSubmittedChart: submittedFlag,
          detail: resultCode,
          meta: `from_unlock_cta=${fromUnlock};submit_count=${submitSeq}`
        });
      };
    }

    const solarDateEl = document.getElementById("solarDate");
    const sDateVal = solarDateEl ? solarDateEl.value.trim() : "";

    if (!sDateVal) {
      if (isManual) {
        if (reportChartClick) reportChartClick("validation_empty_date", hasSubmittedChart);
        showFormError("請先選擇國曆出生年月日。");
      }
      return;
    }

    if (!window.ZiWeiCore.parseSolarDate(sDateVal)) {
      if (isManual) {
        if (reportChartClick) reportChartClick("validation_invalid_date", hasSubmittedChart);
        showFormError("出生日期格式不正確（請選擇 1900–2099 年間的有效日期）。");
      }
      return;
    }

    if (isManual) {
      hideFormError();
    }

    const loaded = await ensureDatabasesLoaded();
    if (!loaded) {
      if (isManual) {
        if (reportChartClick) reportChartClick("db_load_error", hasSubmittedChart);
        showFormError("命盤解析資料暫時無法載入，請重新整理頁面後再試。");
      }
      return;
    }

    const hourVal = parseInt(document.getElementById("hourBranch").value, 10);
    const genderVal = document.getElementById("gender").value;

    let chart;
    try {
      chart = window.ZiWeiCore.calculateZiWeiFromSolar({
        solarDateStr: sDateVal,
        hourOptionValue: hourVal,
        gender: genderVal
      });
    } catch (err) {
      console.error("[ZiWei] 排盤運算失敗：", err);
      if (isManual) {
        if (reportChartClick) reportChartClick("calc_error", hasSubmittedChart);
        showFormError("排盤運算發生異常，請確認日期後再試。");
      }
      return;
    }

    // 純前端即時渲染，不進行任何雲端寫入或 Turnstile 驗證
    if (isManual) {
      hasSubmittedChart = true;
      unlockAnnualFortune();
    }
    renderChart(chart);
    if (isManual && reportChartClick) {
      reportChartClick("success", true);
    }

    if (!isManual) {
      return;
    }

    hasUserChartInteraction = true;
    syncBookingDefaultsFromChartForm();

    const rawName = document.getElementById("userName")
      ? document.getElementById("userName").value.trim()
      : "";
    const displayName = rawName || "朋友";
    const noticeEl = document.getElementById("chartReadyNotice");
    if (noticeEl) {
      noticeEl.textContent = "";
      noticeEl.appendChild(document.createTextNode("✨ 親愛的 "));
      const nameSpan = document.createElement("span");
      nameSpan.className = "highlight-name";
      nameSpan.textContent = displayName;
      noticeEl.appendChild(nameSpan);
      noticeEl.appendChild(document.createTextNode("，您的專屬命盤已排定完成！點選命盤中任一宮位即可切換解析，下方還有流年運勢解析，建議可先"));
      const strongEl = document.createElement("strong");
      strongEl.textContent = "截圖儲存";
      noticeEl.appendChild(strongEl);
      noticeEl.appendChild(document.createTextNode("命盤喔！"));
      noticeEl.style.display = "block";
    }

    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        scrollToChartWithNotice();
      });
    });
  }

  /* ==================== 方案介紹圖片動態輪播 ==================== */
  function initPlansCarousel() {
    const section = document.getElementById("plansSection");
    const track = document.getElementById("plansTrack");
    const dotsEl = document.getElementById("plansDots");
    const counterEl = document.getElementById("plansCounter");
    const prevBtn = document.getElementById("plansPrevBtn");
    const nextBtn = document.getElementById("plansNextBtn");
    if (!section || !track || !dotsEl || !counterEl) return Promise.resolve(false);

    const getSlides = () => Array.prototype.slice.call(track.querySelectorAll(".plans-slide"));
    let activeIdx = 0;
    let rafId = null;

    function updatePagination(idx) {
      const slides = getSlides();
      const total = slides.length;
      if (total === 0) return;

      activeIdx = Math.max(0, Math.min(total - 1, idx));
      counterEl.textContent = `${activeIdx + 1} / ${total}`;

      const dots = dotsEl.children;
      for (let i = 0; i < dots.length; i++) {
        const isCurrent = i === activeIdx;
        dots[i].classList.toggle("is-active", isCurrent);
        dots[i].setAttribute("aria-selected", isCurrent ? "true" : "false");
      }

      if (prevBtn) prevBtn.disabled = activeIdx <= 0;
      if (nextBtn) nextBtn.disabled = activeIdx >= total - 1;
    }

    function scrollToSlide(idx) {
      const slides = getSlides();
      if (!slides.length) return;
      const safeIdx = Math.max(0, Math.min(slides.length - 1, idx));
      const slideWidth = track.clientWidth || slides[0].offsetWidth || 1;
      track.scrollTo({
        left: safeIdx * slideWidth,
        behavior: prefersReducedMotion() ? "auto" : "smooth"
      });
      updatePagination(safeIdx);
    }

    function refreshCarouselState() {
      const slides = getSlides();
      const total = slides.length;
      const portalPlansBtn = document.getElementById("portalPlansBtn");

      if (total === 0) {
        section.classList.add("is-hidden");
        section.classList.remove("is-single");
        if (portalPlansBtn) portalPlansBtn.classList.add("is-hidden");
        return;
      }

      section.classList.remove("is-hidden");
      section.classList.toggle("is-single", total === 1);
      if (portalPlansBtn) portalPlansBtn.classList.remove("is-hidden");

      dotsEl.textContent = "";
      if (total > 1) {
        const frag = document.createDocumentFragment();
        slides.forEach((_, idx) => {
          const dot = document.createElement("button");
          dot.type = "button";
          dot.className = "plans-dot";
          dot.setAttribute("role", "tab");
          dot.setAttribute("aria-label", `檢視第 ${idx + 1} 張方案圖片`);
          dot.addEventListener("click", () => scrollToSlide(idx));
          frag.appendChild(dot);
        });
        dotsEl.appendChild(frag);
      }

      const currentWidth = track.clientWidth || 1;
      const computedIdx = Math.round(track.scrollLeft / currentWidth);
      updatePagination(computedIdx);
    }

    track.addEventListener("scroll", () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const w = track.clientWidth || 1;
        updatePagination(Math.round(track.scrollLeft / w));
      });
    }, { passive: true });

    if (prevBtn) prevBtn.addEventListener("click", () => scrollToSlide(activeIdx - 1));
    if (nextBtn) nextBtn.addEventListener("click", () => scrollToSlide(activeIdx + 1));

    // 加上 cache: 'no-cache' 避免瀏覽器讀到過期圖片清單
    plansLoadPromise = fetchJsonData(PLANS_MANIFEST_URL, { cache: "no-cache" })
      .then((manifest) => {
        const list = Array.isArray(manifest)
          ? manifest
          : (manifest && Array.isArray(manifest.images) ? manifest.images : []);

        const validFiles = list
          .filter((name) => typeof name === "string" && name.trim() !== "")
          .map((name) => name.trim())
          .filter((name) => !name.includes("/") && !name.includes("\\") && !name.includes(".."));

        if (validFiles.length === 0) {
          section.classList.add("is-hidden");
          const portalPlansBtn = document.getElementById("portalPlansBtn");
          if (portalPlansBtn) portalPlansBtn.classList.add("is-hidden");
          return false;
        }

        track.textContent = "";
        const frag = document.createDocumentFragment();
        validFiles.forEach((fileName, idx) => {
          const slide = document.createElement("div");
          slide.className = "plans-slide";

          const img = document.createElement("img");
          img.src = `assets/plans/${encodeURIComponent(fileName)}`;
          img.alt = `諮詢方案介紹 ${idx + 1}`;
          img.loading = "lazy";
          img.decoding = "async";
          img.tabIndex = 0;
          img.setAttribute("role", "button");
          img.setAttribute("aria-label", `點擊放大檢視第 ${idx + 1} 張方案圖片`);
          img.addEventListener("error", () => {
            if (slide.parentNode) {
              slide.parentNode.removeChild(slide);
              refreshCarouselState();
            }
          });

          let touchStartX = 0;
          let touchStartY = 0;
          let movedTooFar = false;
          img.addEventListener("touchstart", (ev) => {
            movedTooFar = false;
            if (ev.touches && ev.touches.length === 1) {
              touchStartX = ev.touches[0].clientX;
              touchStartY = ev.touches[0].clientY;
            }
          }, { passive: true });
          img.addEventListener("touchmove", (ev) => {
            if (ev.touches && ev.touches.length === 1) {
              const dx = Math.abs(ev.touches[0].clientX - touchStartX);
              const dy = Math.abs(ev.touches[0].clientY - touchStartY);
              if (dx > 10 || dy > 10) movedTooFar = true;
            }
          }, { passive: true });

          const triggerOpen = () => {
            if (Date.now() - lastMultiTouchTime < 450) return;
            const liveSlides = getSlides();
            const clickedIdx = liveSlides.indexOf(slide);
            if (clickedIdx < 0) return;
            const images = liveSlides
              .map((s) => s.querySelector("img"))
              .filter(Boolean)
              .map((el) => ({ src: el.src, alt: el.alt || "方案介紹圖片" }));
            if (images.length === 0) return;
            openPlansLightbox(images, clickedIdx, (finalIdx) => {
              const w = track.clientWidth || 1;
              track.scrollLeft = finalIdx * w;
              updatePagination(finalIdx);
            });
          };

          img.addEventListener("click", () => {
            if (movedTooFar) {
              movedTooFar = false;
              return;
            }
            triggerOpen();
          });
          img.addEventListener("keydown", (ev) => {
            if (ev.key === "Enter" || ev.key === " ") {
              ev.preventDefault();
              triggerOpen();
            }
          });

          slide.appendChild(img);
          frag.appendChild(slide);
        });

        track.appendChild(frag);
        refreshCarouselState();
        return true;
      })
      .catch((err) => {
        console.warn("[Plans] 方案圖片清單載入失敗，已自動隱藏區塊：", err);
        section.classList.add("is-hidden");
        const portalPlansBtn = document.getElementById("portalPlansBtn");
        if (portalPlansBtn) portalPlansBtn.classList.add("is-hidden");
        return false;
      });

    return plansLoadPromise;
  }

  /* ==================== 方案圖片放大檢視燈箱 ==================== */
  function updateLightboxPagination(idx) {
    const track = document.getElementById("plansLightboxTrack");
    const dotsEl = document.getElementById("plansLightboxDots");
    const counterEl = document.getElementById("plansLightboxCounter");
    const prevBtn = document.getElementById("plansLightboxPrevBtn");
    const nextBtn = document.getElementById("plansLightboxNextBtn");
    if (!track) return;

    const total = track.children.length;
    if (total === 0) return;

    lightboxActiveIdx = Math.max(0, Math.min(total - 1, idx));
    if (counterEl) {
      counterEl.textContent = `${lightboxActiveIdx + 1} / ${total}`;
    }
    if (dotsEl) {
      const dots = dotsEl.children;
      for (let i = 0; i < dots.length; i++) {
        const isCurrent = i === lightboxActiveIdx;
        dots[i].classList.toggle("is-active", isCurrent);
        dots[i].setAttribute("aria-selected", isCurrent ? "true" : "false");
      }
    }
    if (prevBtn) prevBtn.disabled = lightboxActiveIdx <= 0;
    if (nextBtn) nextBtn.disabled = lightboxActiveIdx >= total - 1;
  }

  function scrollLightboxToSlide(idx, instant) {
    const track = document.getElementById("plansLightboxTrack");
    if (!track || track.children.length === 0) return;
    const total = track.children.length;
    const safeIdx = Math.max(0, Math.min(total - 1, idx));
    const slideWidth = track.clientWidth || window.innerWidth || 1;
    if (instant || prefersReducedMotion()) {
      track.scrollLeft = safeIdx * slideWidth;
    } else {
      track.scrollTo({ left: safeIdx * slideWidth, behavior: "smooth" });
    }
    updateLightboxPagination(safeIdx);
  }

  function openPlansLightbox(images, startIndex, onCloseSync) {
    const lightbox = document.getElementById("plansLightbox");
    const track = document.getElementById("plansLightboxTrack");
    const dotsEl = document.getElementById("plansLightboxDots");
    const closeBtn = document.getElementById("plansLightboxCloseBtn");
    if (!lightbox || !track || !Array.isArray(images) || images.length === 0 || lightboxIsOpen) return;

    lastFocusedBeforeLightbox = document.activeElement;
    lightboxSyncCallback = typeof onCloseSync === "function" ? onCloseSync : null;

    track.textContent = "";
    const slideFrag = document.createDocumentFragment();
    images.forEach((item, idx) => {
      const slide = document.createElement("div");
      slide.className = "plans-lightbox-slide";

      const img = document.createElement("img");
      img.src = item.src;
      img.alt = item.alt || `諮詢方案介紹 ${idx + 1}`;
      img.decoding = "async";
      img.draggable = false;

      slide.appendChild(img);
      slideFrag.appendChild(slide);
    });
    track.appendChild(slideFrag);

    lightbox.classList.toggle("is-single", images.length <= 1);

    if (dotsEl) {
      dotsEl.textContent = "";
      if (images.length > 1) {
        const dotFrag = document.createDocumentFragment();
        images.forEach((_, idx) => {
          const dot = document.createElement("button");
          dot.type = "button";
          dot.className = "plans-lightbox-dot";
          dot.setAttribute("role", "tab");
          dot.setAttribute("aria-label", `檢視第 ${idx + 1} 張放大圖片`);
          dot.addEventListener("click", () => scrollLightboxToSlide(idx, false));
          dotFrag.appendChild(dot);
        });
        dotsEl.appendChild(dotFrag);
      }
    }

    const safeStartIdx = Math.max(0, Math.min(images.length - 1, startIndex || 0));
    lightboxActiveIdx = safeStartIdx;

    trackEvent("open_plans_lightbox", {
      hasSubmittedChart: hasSubmittedChart,
      detail: `slide_${safeStartIdx + 1}`,
      meta: `total=${images.length}`
    });

    lockBodyScroll();

    lightboxIsOpen = true;
    lightbox.classList.add("is-open");
    lightbox.setAttribute("aria-hidden", "false");

    requestAnimationFrame(() => {
      scrollLightboxToSlide(safeStartIdx, true);
    });

    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function closePlansLightbox() {
    const lightbox = document.getElementById("plansLightbox");
    if (!lightbox || !lightboxIsOpen) return;

    const finalIdx = lightboxActiveIdx;
    const syncCb = lightboxSyncCallback;
    lightboxSyncCallback = null;

    lightboxIsOpen = false;
    lightbox.classList.remove("is-open");
    lightbox.setAttribute("aria-hidden", "true");

    unlockBodyScroll();

    if (syncCb) syncCb(finalIdx);

    if (lastFocusedBeforeLightbox && typeof lastFocusedBeforeLightbox.focus === "function") {
      lastFocusedBeforeLightbox.focus({ preventScroll: true });
    }
    lastFocusedBeforeLightbox = null;
  }

  function initPlansLightbox() {
    const lightbox = document.getElementById("plansLightbox");
    const track = document.getElementById("plansLightboxTrack");
    const closeBtn = document.getElementById("plansLightboxCloseBtn");
    const prevBtn = document.getElementById("plansLightboxPrevBtn");
    const nextBtn = document.getElementById("plansLightboxNextBtn");
    if (!lightbox || !track) return;

    if (closeBtn) closeBtn.addEventListener("click", closePlansLightbox);
    if (prevBtn) prevBtn.addEventListener("click", () => scrollLightboxToSlide(lightboxActiveIdx - 1, false));
    if (nextBtn) nextBtn.addEventListener("click", () => scrollLightboxToSlide(lightboxActiveIdx + 1, false));

    let rafId = null;
    track.addEventListener("scroll", () => {
      if (!lightboxIsOpen || rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const w = track.clientWidth || 1;
        updateLightboxPagination(Math.round(track.scrollLeft / w));
      });
    }, { passive: true });

    track.addEventListener("click", (ev) => {
      if (Date.now() - lastMultiTouchTime < 450) return;
      if (ev.target && ev.target.classList && ev.target.classList.contains("plans-lightbox-slide")) {
        closePlansLightbox();
      }
    });

    lightbox.addEventListener("touchmove", (ev) => {
      if (ev.touches && ev.touches.length === 1 && (!ev.target.closest || !ev.target.closest(".plans-lightbox-track"))) {
        ev.preventDefault();
      }
    }, { passive: false });
  }

  /* ==================== 預約 2027 流年專屬諮詢表單 ==================== */
  function syncBookingDefaultsFromChartForm() {
    if (!hasUserChartInteraction) return;
    const userNameEl = document.getElementById("userName");
    const solarDateEl = document.getElementById("solarDate");
    const genderEl = document.getElementById("gender");
    const hourEl = document.getElementById("hourBranch");

    const bookingNameEl = document.getElementById("bookingName");
    const bookingDateEl = document.getElementById("bookingBirthDate");
    const bookingHourEl = document.getElementById("bookingBirthHour");

    if (!bookingDirty.name && bookingNameEl && userNameEl) {
      bookingNameEl.value = userNameEl.value.trim();
    }

    if (!bookingDirty.gender && genderEl) {
      const targetGender = genderEl.value === "M" ? "男" : "女";
      const radio = document.querySelector(`input[name="bookingGender"][value="${targetGender}"]`);
      if (radio) radio.checked = true;
    }

    if (!bookingDirty.birthDate && bookingDateEl && solarDateEl && solarDateEl.value.trim()) {
      bookingDateEl.value = solarDateEl.value.trim();
    }

    if (!bookingDirty.birthHour && bookingHourEl && hourEl) {
      const mapped = HOUR_INDEX_TO_BOOKING_VALUE[hourEl.value];
      if (mapped) bookingHourEl.value = mapped;
    }
  }

  function getSelectedRadioValue(name) {
    const el = document.querySelector(`input[name="${name}"]:checked`);
    return el ? el.value : "";
  }

  function getSelectedPlanMaxTopics() {
    const planEl = document.querySelector('input[name="bookingPlan"]:checked');
    if (!planEl) return 0;
    const max = parseInt(planEl.dataset.maxTopics, 10);
    return isNaN(max) ? 0 : max;
  }

  function isPlan1Restricted() {
    const planEl = document.querySelector('input[name="bookingPlan"]:checked');
    return Boolean(planEl && planEl.dataset.topicScope === "plan1");
  }

  function isTopicAllowedForCurrentPlan(topicValue) {
    if (!isPlan1Restricted()) return true;
    return PLAN1_ALLOWED_TOPICS.indexOf(topicValue) !== -1;
  }

  function setTopicsNotice(message) {
    const el = document.getElementById("bookingTopicsNotice");
    if (!el) return;
    if (message) {
      el.textContent = message;
      el.classList.remove("is-hidden");
    } else {
      el.textContent = "";
      el.classList.add("is-hidden");
    }
  }

  function updateTopicsState(isPlanSwitch) {
    const statusEl = document.getElementById("bookingTopicsStatus");
    const checkboxes = Array.prototype.slice.call(
      document.querySelectorAll('input[name="bookingTopics"]')
    );
    const maxAllowed = getSelectedPlanMaxTopics();

    if (maxAllowed === 0) {
      checkboxes.forEach((cb) => {
        cb.disabled = true;
        const chip = cb.closest(".choice-chip");
        if (chip) {
          chip.classList.remove("is-plan-excluded");
          chip.removeAttribute("title");
        }
      });
      if (statusEl) statusEl.textContent = "請先選擇上方預約方案";
      return;
    }

    const plan1Only = isPlan1Restricted();
    const checkedBoxes = checkboxes.filter((cb) => cb.checked);
    const hasDisallowedChecked = plan1Only && checkedBoxes.some(
      (cb) => PLAN1_ALLOWED_TOPICS.indexOf(cb.value) === -1
    );

    if (isPlanSwitch) {
      if (hasDisallowedChecked || checkedBoxes.length > maxAllowed) {
        checkboxes.forEach((cb) => { cb.checked = false; });
        setTopicsNotice(
          plan1Only
            ? "已切換為方案一，僅限從「職涯／感情／財運」中擇 1 項，請重新選擇喔！"
            : `已切換方案，請重新選擇（最多 ${maxAllowed} 項）喔！`
        );
      } else {
        setTopicsNotice("");
      }
    } else if (hasDisallowedChecked) {
      checkboxes.forEach((cb) => {
        if (PLAN1_ALLOWED_TOPICS.indexOf(cb.value) === -1) {
          cb.checked = false;
        }
      });
    }

    const currentChecked = checkboxes.filter((cb) => cb.checked);
    const reachedLimit = currentChecked.length >= maxAllowed;
    checkboxes.forEach((cb) => {
      const isExcluded = plan1Only && PLAN1_ALLOWED_TOPICS.indexOf(cb.value) === -1;
      const chip = cb.closest(".choice-chip");
      if (isExcluded) {
        cb.checked = false;
        cb.disabled = true;
        if (chip) {
          chip.classList.add("is-plan-excluded");
          chip.title = "方案二／方案三適用";
        }
      } else {
        if (chip) {
          chip.classList.remove("is-plan-excluded");
          chip.removeAttribute("title");
        }
        cb.disabled = reachedLimit && !cb.checked;
      }
    });

    if (statusEl) {
      statusEl.textContent = plan1Only
        ? `方案一（三擇一）已選 ${currentChecked.length} / 1 項`
        : `已選擇 ${currentChecked.length} / ${maxAllowed} 項`;
    }
  }

  function updateBirthPlaceConditional() {
    const place = getSelectedRadioValue("bookingBirthPlace");
    const wrap = document.getElementById("bookingOtherCountryWrap");
    const input = document.getElementById("bookingOtherCountry");
    if (!wrap || !input) return;

    const isOther = place === "其他國家";
    wrap.classList.toggle("is-hidden", !isOther);
    input.required = isOther;
    if (!isOther) {
      input.value = "";
    }
  }

  function generateLocalBookingSerial() {
    const now = new Date();
    const mm = pad2(now.getMonth() + 1);
    const dd = pad2(now.getDate());
    const rand = String(Math.floor(Math.random() * 1000)).padStart(3, "0");
    return `${mm}${dd}${rand}`;
  }

  function showBookingSuccess(bookingCode) {
    lastBookingCode = String(bookingCode || "");
    const formEl = document.getElementById("bookingForm");
    const successEl = document.getElementById("bookingSuccessCard");
    const serialEl = document.getElementById("bookingSerialDisplay");
    const copyBtn = document.getElementById("copyBookingMsgBtn");
    const sectionEl = document.getElementById("bookingSection");

    if (serialEl) serialEl.textContent = lastBookingCode;
    if (copyBtn) copyBtn.textContent = "複製預約序號";
    if (formEl) formEl.classList.add("is-hidden");
    if (successEl) successEl.classList.remove("is-hidden");
    if (sectionEl) smoothScrollToElement(sectionEl, 14, 520);
  }

  function copyTextWithFallback(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).catch(() => fallbackExecCopy(text));
    }
    return fallbackExecCopy(text);
  }

  function fallbackExecCopy(text) {
    return new Promise((resolve, reject) => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        ta.setSelectionRange(0, text.length);
      } catch (e) {}
      try {
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error("execCommand copy returned false"));
      } catch (err) {
        document.body.removeChild(ta);
        reject(err);
      }
    });
  }

  function failBookingValidation(message, targetEl) {
    showBookingError(message);
    if (targetEl) {
      const scrollTarget = (targetEl.closest && targetEl.closest(".form-group")) || targetEl;
      smoothScrollToElement(scrollTarget, 24, 380);
      if (typeof targetEl.focus === "function" && targetEl.matches && targetEl.matches("input, select, textarea, button")) {
        setTimeout(() => {
          try {
            targetEl.focus({ preventScroll: true });
          } catch (e) {}
        }, prefersReducedMotion() ? 0 : 260);
      }
    }
  }

  async function handleBookingSubmit(ev) {
    ev.preventDefault();
    if (isSubmittingBooking) return;
    hideBookingError();

    const bookingNameEl = document.getElementById("bookingName");
    const bookingIgEl = document.getElementById("bookingIg");
    const bookingBirthDateEl = document.getElementById("bookingBirthDate");
    const bookingBirthHourEl = document.getElementById("bookingBirthHour");
    const bookingOtherCountryEl = document.getElementById("bookingOtherCountry");
    const bookingNotesEl = document.getElementById("bookingNotes");
    const confirmDisclaimerEl = document.getElementById("bookingConfirmDisclaimer");
    const confirmBirthTimeEl = document.getElementById("bookingConfirmBirthTime");
    const confirmPrivacyEl = document.getElementById("bookingConfirmPrivacy");

    const bookingName = (bookingNameEl ? bookingNameEl.value : "").trim();
    const normalizedIg = normalizeIgAccount(bookingIgEl ? bookingIgEl.value : "");
    if (bookingIgEl && normalizedIg && bookingIgEl.value.trim() !== normalizedIg) {
      bookingIgEl.value = normalizedIg;
    }
    const bookingGender = getSelectedRadioValue("bookingGender");
    const bookingBirthDate = (bookingBirthDateEl ? bookingBirthDateEl.value : "").trim();
    const bookingBirthHour = (bookingBirthHourEl ? bookingBirthHourEl.value : "").trim();
    const bookingBirthPlace = getSelectedRadioValue("bookingBirthPlace");
    const bookingOtherCountry = (bookingOtherCountryEl ? bookingOtherCountryEl.value : "").trim();
    const bookingPlan = getSelectedRadioValue("bookingPlan");
    const maxTopics = getSelectedPlanMaxTopics();
    const bookingTopics = Array.prototype.slice
      .call(document.querySelectorAll('input[name="bookingTopics"]:checked'))
      .map((cb) => cb.value);
    const bookingNotes = (bookingNotesEl ? bookingNotesEl.value : "").trim();
    const bookingTimeSlots = Array.prototype.slice
      .call(document.querySelectorAll('input[name="bookingTimeSlots"]:checked'))
      .map((cb) => cb.value);
    const confirmDisclaimer = Boolean(confirmDisclaimerEl && confirmDisclaimerEl.checked);
    const confirmBirthTime = Boolean(confirmBirthTimeEl && confirmBirthTimeEl.checked);
    const confirmPrivacy = Boolean(confirmPrivacyEl && confirmPrivacyEl.checked);
    const hpFieldVal = document.getElementById("_hp_field")
      ? document.getElementById("_hp_field").value
      : "";

    const planCode = getBookingPlanCode(bookingPlan);
    const reportBookingError = (reason, extraMeta) => {
      const metaParts = [`plan=${planCode}`];
      if (extraMeta) metaParts.push(extraMeta);
      trackEvent("booking_submit_error", {
        hasSubmittedChart: hasSubmittedChart,
        detail: reason,
        meta: metaParts.join(";")
      });
    };

    if (!bookingName) {
      reportBookingError("missing_name");
      failBookingValidation("請填寫「怎麼稱呼你？」。", bookingNameEl);
      return;
    }
    if (!normalizedIg) {
      reportBookingError("missing_ig");
      failBookingValidation("請填寫完整的 IG 帳號，方便我們核對你的私訊。", bookingIgEl);
      return;
    }
    if (!IG_ACCOUNT_PATTERN.test(normalizedIg)) {
      reportBookingError("invalid_ig");
      failBookingValidation("IG 帳號格式不正確（請填 1–30 位英數字、小數點或底線，不含空白）。", bookingIgEl);
      return;
    }
    if (!bookingGender) {
      reportBookingError("missing_gender");
      failBookingValidation("請選擇生理性別。", document.querySelector('input[name="bookingGender"]'));
      return;
    }
    if (!window.ZiWeiCore.parseSolarDate(bookingBirthDate)) {
      reportBookingError("invalid_birth_date");
      failBookingValidation("請選擇有效的國曆出生年月日（1900–2099）。", bookingBirthDateEl);
      return;
    }
    if (!bookingBirthHour) {
      reportBookingError("missing_birth_hour");
      failBookingValidation("請選擇出生時間。", bookingBirthHourEl);
      return;
    }
    if (!bookingBirthPlace) {
      reportBookingError("missing_birth_place");
      failBookingValidation("請選擇出生地。", document.querySelector('input[name="bookingBirthPlace"]'));
      return;
    }
    if (bookingBirthPlace === "其他國家" && !bookingOtherCountry) {
      reportBookingError("missing_other_country");
      failBookingValidation("選擇「其他國家」時，請填寫國家／城市。", bookingOtherCountryEl);
      return;
    }
    if (!bookingPlan || maxTopics === 0) {
      reportBookingError("missing_plan");
      failBookingValidation("請先選擇想預約的方案。", document.querySelector('input[name="bookingPlan"]'));
      return;
    }
    const plan1Only = isPlan1Restricted();
    if (bookingTopics.length === 0) {
      reportBookingError("missing_topics");
      failBookingValidation(
        plan1Only
          ? "方案一請從「職涯／感情／財運」中擇 1 項優先釐清的方向喔！"
          : (maxTopics === 1
            ? "此方案請擇 1 項優先釐清的方向喔！"
            : "請至少選擇 1 項優先釐清的方向（最多 3 項）。"),
        document.getElementById("bookingTopicsGroup")
      );
      return;
    }
    if (plan1Only && bookingTopics.some((t) => PLAN1_ALLOWED_TOPICS.indexOf(t) === -1)) {
      reportBookingError("plan1_invalid_topic");
      failBookingValidation(
        "方案一僅限從「職涯／感情／財運」中三擇一，請重新選擇喔！",
        document.getElementById("bookingTopicsGroup")
      );
      return;
    }
    if (bookingTopics.length > maxTopics) {
      reportBookingError("topics_exceed_limit");
      failBookingValidation(
        plan1Only
          ? "方案一僅限從「職涯／感情／財運」中三擇一喔！"
          : (maxTopics === 1
            ? "此方案請擇 1 項喔！"
            : "方案二／方案三最多選擇 3 項喔！"),
        document.getElementById("bookingTopicsGroup")
      );
      return;
    }
    if (!confirmDisclaimer || !confirmBirthTime || !confirmPrivacy) {
      const confirmStep = !confirmDisclaimer
        ? "disclaimer"
        : (!confirmBirthTime ? "birth_time" : "privacy");
      reportBookingError("missing_confirm", `step=${confirmStep}`);
      const firstUnchecked = !confirmDisclaimer
        ? confirmDisclaimerEl
        : (!confirmBirthTime ? confirmBirthTimeEl : confirmPrivacyEl);
      failBookingValidation("請先勾選「預約前小確認」的三項確認喔！", firstUnchecked);
      return;
    }

    // 本機 file:// 預覽模式：略過 Turnstile 與 GAS 寫入，直接展示完成畫面
    if (isLocalPreviewMode()) {
      trackEvent("booking_submit_success", {
        hasSubmittedChart: hasSubmittedChart,
        detail: planCode,
        meta: `topics_count=${bookingTopics.length};has_notes=${bookingNotes ? 1 : 0};preview=1`
      });
      showBookingSuccess(generateLocalBookingSerial());
      return;
    }

    const nowMs = Date.now();
    if (lastBookingSubmitAt > 0 && nowMs - lastBookingSubmitAt < BOOKING_COOLDOWN_MS) {
      reportBookingError("client_cooldown");
      const waitSec = Math.ceil((BOOKING_COOLDOWN_MS - (nowMs - lastBookingSubmitAt)) / 1000);
      showBookingError(`操作太頻繁，請稍候 ${waitSec} 秒後再送出喔！`);
      return;
    }

    const cfToken = getTurnstileToken();
    if (!cfToken) {
      reportBookingError("turnstile_missing");
      failBookingValidation("請先完成上方安全驗證再送出預約喔！", document.getElementById("bookingTurnstileWrap"));
      return;
    }

    const submitBtn = document.getElementById("bookingSubmitBtn");
    const originalBtnText = submitBtn ? submitBtn.textContent : "送出預約資料";
    isSubmittingBooking = true;
    lastBookingSubmitAt = nowMs;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "送出中...";
    }

    const payload = {
      action: "booking",
      name: bookingName,
      igAccount: normalizedIg,
      gender: bookingGender,
      birthDate: bookingBirthDate,
      birthHour: bookingBirthHour,
      birthPlace: bookingBirthPlace,
      otherCountry: bookingBirthPlace === "其他國家" ? bookingOtherCountry : "",
      plan: bookingPlan,
      topics: bookingTopics,
      notes: bookingNotes,
      timeSlots: bookingTimeSlots,
      confirmDisclaimer: confirmDisclaimer,
      confirmBirthTime: confirmBirthTime,
      confirmPrivacy: confirmPrivacy,
      cfToken: cfToken,
      _hp_field: hpFieldVal
    };

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timeoutId = controller
      ? setTimeout(() => controller.abort(), GAS_FETCH_TIMEOUT_MS)
      : null;

    try {
      const fetchOpts = {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      };
      if (controller) fetchOpts.signal = controller.signal;

      const response = await fetch(GAS_WEBAPP_URL, fetchOpts);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const contentType = response.headers.get("content-type") || "";
      if (contentType && !contentType.toLowerCase().includes("application/json")) {
        throw new Error("Unexpected non-JSON response");
      }

      let result;
      try {
        result = await response.json();
      } catch (parseErr) {
        throw new Error("Invalid JSON response");
      }

      if (result && result.status === "success" && result.bookingCode) {
        trackEvent("booking_submit_success", {
          hasSubmittedChart: hasSubmittedChart,
          detail: planCode,
          meta: `topics_count=${bookingTopics.length};has_notes=${bookingNotes ? 1 : 0};preview=0`
        });
        showBookingSuccess(result.bookingCode);
        return;
      }

      const errorCode = result && typeof result.code === "string" ? result.code : "";
      if (errorCode === "RATE_LIMITED") {
        reportBookingError("gas_rate_limited");
        showBookingError("目前送出請求較頻繁，請稍候 1 分鐘後再試，或直接私訊星續 IG 喔！");
      } else if (errorCode === "TURNSTILE_FAILED") {
        reportBookingError("gas_turnstile_failed");
        showBookingError("安全驗證未通過或已過期，請重新完成上方驗證後再送出一次！");
      } else if (errorCode === "BUSY") {
        reportBookingError("gas_busy");
        showBookingError("系統目前忙碌中，請稍候幾秒後再送出一次喔！");
      } else if (errorCode === "VALIDATION_ERROR") {
        reportBookingError("gas_validation_error");
        showBookingError("部分欄位格式不符合要求，請檢查所有必填欄位後再試！");
      } else {
        reportBookingError("gas_unknown_error");
        showBookingError("預約送出未能完成，請確認欄位與安全驗證後再試，或直接私訊星續 IG 喔！");
      }
    } catch (err) {
      if (err && err.name === "AbortError") {
        reportBookingError("network_timeout");
      } else if (err && /^HTTP \d+/.test(err.message || "")) {
        reportBookingError("network_http_error");
      } else {
        reportBookingError("network_error");
      }
      console.error("[Booking] 送出失敗：", err);
      showBookingError("送出時發生暫時性連線異常，請稍後再試或直接私訊星續 IG 喔！");
    } finally {
      if (timeoutId !== null) clearTimeout(timeoutId);
      resetTurnstileWidget();
      isSubmittingBooking = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalBtnText;
      }
    }
  }

  function initBookingForm() {
    const formEl = document.getElementById("bookingForm");
    if (!formEl) return;

    const bookingNameEl = document.getElementById("bookingName");
    const bookingIgEl = document.getElementById("bookingIg");
    const bookingHourEl = document.getElementById("bookingBirthHour");
    const copyBtn = document.getElementById("copyBookingMsgBtn");
    const resetBtn = document.getElementById("bookingResetBtn");

    if (bookingNameEl) {
      bookingNameEl.addEventListener("input", () => { bookingDirty.name = true; });
    }
    if (bookingIgEl) {
      bookingIgEl.addEventListener("blur", () => {
        const cleaned = normalizeIgAccount(bookingIgEl.value);
        if (cleaned && bookingIgEl.value.trim() !== cleaned) {
          bookingIgEl.value = cleaned;
        }
      });
    }
    document.querySelectorAll('input[name="bookingGender"]').forEach((el) => {
      el.addEventListener("change", () => { bookingDirty.gender = true; });
    });
    if (bookingHourEl) {
      bookingHourEl.addEventListener("change", () => { bookingDirty.birthHour = true; });
    }

    document.querySelectorAll('input[name="bookingBirthPlace"]').forEach((el) => {
      el.addEventListener("change", updateBirthPlaceConditional);
    });

    document.querySelectorAll('input[name="bookingPlan"]').forEach((el) => {
      el.addEventListener("change", () => updateTopicsState(true));
    });

    document.querySelectorAll('input[name="bookingTopics"]').forEach((cb) => {
      cb.addEventListener("change", () => {
        const maxAllowed = getSelectedPlanMaxTopics();
        if (maxAllowed > 0) {
          if (cb.checked && !isTopicAllowedForCurrentPlan(cb.value)) {
            cb.checked = false;
            setTopicsNotice("方案一僅限從「職涯／感情／財運」中三擇一喔！");
          } else {
            const checkedCount = document.querySelectorAll('input[name="bookingTopics"]:checked').length;
            if (checkedCount > maxAllowed) {
              cb.checked = false;
              setTopicsNotice(
                maxAllowed === 1
                  ? "方案一僅限從「職涯／感情／財運」中三擇一喔！"
                  : "方案二／方案三最多選擇 3 項喔！"
              );
            } else {
              setTopicsNotice("");
            }
          }
        }
        updateTopicsState(false);
      });
    });

    // 若使用者主動在上方參數配置列修改值，才自動同步到尚未手動編輯的預約欄位
    const userNameEl = document.getElementById("userName");
    const genderEl = document.getElementById("gender");
    const hourEl = document.getElementById("hourBranch");
    const onChartFieldEdit = () => {
      hasUserChartInteraction = true;
      syncBookingDefaultsFromChartForm();
    };
    if (userNameEl) userNameEl.addEventListener("input", onChartFieldEdit);
    if (genderEl) genderEl.addEventListener("change", onChartFieldEdit);
    if (hourEl) hourEl.addEventListener("change", onChartFieldEdit);

    formEl.addEventListener("submit", handleBookingSubmit);

    const copyBookingSerial = (triggerSource) => {
      if (!lastBookingCode) return;
      trackEvent("click_copy_serial", {
        hasSubmittedChart: hasSubmittedChart,
        detail: triggerSource || "copy_btn"
      });
      const msg = `我的序號是 ${lastBookingCode}`;
      copyTextWithFallback(msg)
        .then(() => {
          if (copyBtn) {
            copyBtn.textContent = "已複製 ✓";
            if (copyMsgTimer) clearTimeout(copyMsgTimer);
            copyMsgTimer = setTimeout(() => {
              copyBtn.textContent = "複製預約序號";
            }, 2000);
          }
          showToast("已複製預約序號，快去私訊星續IG吧!");
        })
        .catch(() => {
          showToast(`請手動複製：${msg}`);
        });
    };

    const serialBox = document.getElementById("bookingSerialBox");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => copyBookingSerial("copy_btn"));
    }
    if (serialBox) {
      serialBox.addEventListener("click", () => copyBookingSerial("serial_box"));
    }
    const gotoIgBtn = document.getElementById("bookingGotoIgBtn");
    if (gotoIgBtn) {
      gotoIgBtn.addEventListener("click", () => {
        trackEvent("click_goto_ig", {
          hasSubmittedChart: hasSubmittedChart,
          detail: "booking_success_card",
          useBeacon: true
        });
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        trackEvent("click_booking_reset", {
          hasSubmittedChart: hasSubmittedChart,
          detail: "booking_success_card"
        });
        const successEl = document.getElementById("bookingSuccessCard");
        formEl.reset();
        bookingDirty.name = false;
        bookingDirty.gender = false;
        bookingDirty.birthDate = false;
        bookingDirty.birthHour = false;
        hideBookingError();
        setTopicsNotice("");
        updateBirthPlaceConditional();
        updateTopicsState(false);
        syncBookingDefaultsFromChartForm();
        if (successEl) successEl.classList.add("is-hidden");
        formEl.classList.remove("is-hidden");
        resetTurnstileWidget();
      });
    }

    updateBirthPlaceConditional();
    updateTopicsState(false);
  }

  /* ==================== 捲動、懸浮按鈕與隱私權彈窗 ==================== */
  function getLayoutOffsetTop(el) {
    let top = 0;
    let cur = el;
    while (cur) {
      top += cur.offsetTop || 0;
      cur = cur.offsetParent;
    }
    return top;
  }

  function smoothScrollToY(rawTargetY, duration) {
    if (currentScrollAnimId) {
      cancelAnimationFrame(currentScrollAnimId);
      currentScrollAnimId = null;
    }

    const startY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
    const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const targetY = Math.min(maxScrollY, Math.max(0, rawTargetY));
    const distance = targetY - startY;

    if (Math.abs(distance) < 2) return;

    if (prefersReducedMotion()) {
      window.scrollTo(0, targetY);
      return;
    }

    const startTime = performance.now();
    const total = duration || 720;

    function step(now) {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / total);
      const eased = progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
      window.scrollTo(0, startY + distance * eased);

      if (progress < 1) {
        currentScrollAnimId = requestAnimationFrame(step);
      } else {
        currentScrollAnimId = null;
      }
    }

    currentScrollAnimId = requestAnimationFrame(step);
  }

  function smoothScrollToElement(targetEl, offsetTop, duration) {
    if (!targetEl) return;
    const startY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
    const rect = targetEl.getBoundingClientRect();
    smoothScrollToY(startY + rect.top - (offsetTop || 12), duration);
  }

  function scrollToChartWithNotice() {
    const noticeEl = document.getElementById("chartReadyNotice");
    const chartEl = document.getElementById("chartViewport");
    if (!chartEl) return;

    const isNoticeVisible = noticeEl && noticeEl.offsetHeight > 0;
    if (!isNoticeVisible) {
      smoothScrollToElement(chartEl, 12, 720);
      return;
    }

    const noticeDocTop = getLayoutOffsetTop(noticeEl);
    const chartDocBottom = getLayoutOffsetTop(chartEl) + chartEl.offsetHeight;
    const combinedHeight = chartDocBottom - noticeDocTop;
    const viewportH = window.innerHeight || document.documentElement.clientHeight || 0;

    const topPadding = combinedHeight + 20 <= viewportH
      ? Math.min(18, Math.max(10, Math.floor((viewportH - combinedHeight) / 3)))
      : 8;

    smoothScrollToY(noticeDocTop - topPadding, 720);
  }

  function scrollToChart() {
    if (Date.now() - lastMultiTouchTime < 450) return;
    trackEvent("click_back_to_chart", {
      hasSubmittedChart: hasSubmittedChart,
      detail: "floating_back_btn"
    });
    const chartEl = document.getElementById("chartViewport");
    if (chartEl) {
      smoothScrollToElement(chartEl, 12, 720);
    }
  }

  function updateFloatingBackButton() {
    if (dpIsOpen || privacyModalIsOpen || lightboxIsOpen) return;
    if (window.visualViewport && Math.abs(window.visualViewport.scale - 1) > 0.02) {
      return;
    }
    const btn = document.getElementById("backToChartBtn");
    const chartEl = document.getElementById("chartViewport");
    if (!btn || !chartEl) return;
    const rect = chartEl.getBoundingClientRect();
    btn.classList.toggle("is-visible", rect.bottom < 80);
  }

  function setupFloatingBackObserver() {
    const btn = document.getElementById("backToChartBtn");
    const chartEl = document.getElementById("chartViewport");
    if (!btn || !chartEl) return;

    if (typeof window.IntersectionObserver === "function") {
      const observer = new IntersectionObserver(
        (entries) => {
          if (dpIsOpen || privacyModalIsOpen || lightboxIsOpen) return;
          if (window.visualViewport && Math.abs(window.visualViewport.scale - 1) > 0.02) {
            return;
          }
          const entry = entries && entries[0];
          if (!entry) return;
          btn.classList.toggle(
            "is-visible",
            !entry.isIntersecting && entry.boundingClientRect.bottom < 80
          );
        },
        { rootMargin: "-80px 0px 0px 0px", threshold: 0 }
      );
      observer.observe(chartEl);
      return;
    }

    window.addEventListener("scroll", updateFloatingBackButton, { passive: true });
  }

  function openPrivacyModal(triggerSource) {
    const backdrop = document.getElementById("privacyModalBackdrop");
    if (!backdrop || privacyModalIsOpen) return;
    const sourceTag = typeof triggerSource === "string" && triggerSource.trim()
      ? triggerSource.trim()
      : "unknown";
    trackEvent("click_open_privacy", {
      hasSubmittedChart: hasSubmittedChart,
      detail: sourceTag
    });
    lastFocusedBeforeModal = document.activeElement;
    lockBodyScroll();

    privacyModalIsOpen = true;
    const bodyEl = backdrop.querySelector(".privacy-modal-body");
    if (bodyEl) bodyEl.scrollTop = 0;

    backdrop.classList.add("is-open");
    backdrop.setAttribute("aria-hidden", "false");
    const closeBtn = document.getElementById("privacyModalCloseBtn");
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function closePrivacyModal() {
    const backdrop = document.getElementById("privacyModalBackdrop");
    if (!backdrop || !privacyModalIsOpen) return;
    privacyModalIsOpen = false;
    backdrop.classList.remove("is-open");
    backdrop.setAttribute("aria-hidden", "true");

    unlockBodyScroll();

    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === "function") {
      lastFocusedBeforeModal.focus({ preventScroll: true });
    }
  }

  /* ==================== 原生 scroll-snap 滾輪日期選擇器（保留背景捲動鎖定修正） ==================== */
  const PICKER_BEGIN_YEAR = 1900;
  const PICKER_END_YEAR = 2099;
  const PICKER_ITEM_HEIGHT = 44;

  let dpIsOpen = false;
  let dpActiveInputEl = null;
  let dpSelectedYear = 1995;
  let dpSelectedMonth = 1;
  let dpSelectedDay = 1;
  let dpDayCount = 31;
  let dpSyncingProgrammatically = false;
  let lastFocusedBeforeDatePicker = null;

  function pad2(num) {
    return String(num).padStart(2, "0");
  }

  function daysInSolarMonth(year, month) {
    return new Date(year, month, 0).getDate();
  }

  function buildWheelItems(colEl, values, unitLabel, activeValue) {
    if (!colEl) return;
    colEl.textContent = "";
    const frag = document.createDocumentFragment();
    values.forEach((val) => {
      const div = document.createElement("div");
      const isSelected = val === activeValue;
      div.className = "date-picker-item";
      div.setAttribute("role", "option");
      div.setAttribute("aria-selected", isSelected ? "true" : "false");
      if (isSelected) div.classList.add("is-active");
      div.dataset.value = String(val);
      div.textContent = `${val} ${unitLabel}`;
      frag.appendChild(div);
    });
    colEl.appendChild(frag);
  }

  function updateColumnActiveClass(colEl, activeIndex) {
    if (!colEl) return;
    const items = colEl.children;
    for (let i = 0; i < items.length; i++) {
      const isSelected = i === activeIndex;
      items[i].classList.toggle("is-active", isSelected);
      items[i].setAttribute("aria-selected", isSelected ? "true" : "false");
    }
  }

  function getClampedColumnIndex(colEl) {
    if (!colEl || !colEl.children.length) return 0;
    const rawIdx = Math.round(colEl.scrollTop / PICKER_ITEM_HEIGHT);
    return Math.max(0, Math.min(colEl.children.length - 1, rawIdx));
  }

  function setColumnScrollIndex(colEl, index, smooth) {
    if (!colEl) return;
    const maxIdx = Math.max(0, colEl.children.length - 1);
    const safeIdx = Math.max(0, Math.min(maxIdx, index));
    const targetTop = safeIdx * PICKER_ITEM_HEIGHT;
    if (smooth && !prefersReducedMotion()) {
      colEl.scrollTo({ top: targetTop, behavior: "smooth" });
    } else {
      colEl.scrollTop = targetTop;
    }
    updateColumnActiveClass(colEl, safeIdx);
  }

  function syncDayColumn(year, month, keepDay) {
    const dayCol = document.getElementById("dpColDay");
    if (!dayCol) return;
    const nextDays = daysInSolarMonth(year, month);
    const safeDay = Math.max(1, Math.min(nextDays, keepDay));
    dpSelectedDay = safeDay;

    if (nextDays !== dpDayCount || dayCol.children.length !== nextDays) {
      dpDayCount = nextDays;
      const days = [];
      for (let d = 1; d <= nextDays; d++) days.push(d);
      buildWheelItems(dayCol, days, "日", safeDay);
      dpSyncingProgrammatically = true;
      setColumnScrollIndex(dayCol, safeDay - 1, false);
      setTimeout(() => { dpSyncingProgrammatically = false; }, 0);
    } else {
      updateColumnActiveClass(dayCol, safeDay - 1);
    }
  }

  function openDatePicker(targetInputEl) {
    const backdrop = document.getElementById("datePickerBackdrop");
    const inputEl = targetInputEl || document.getElementById("solarDate");
    const yearCol = document.getElementById("dpColYear");
    const monthCol = document.getElementById("dpColMonth");
    const dayCol = document.getElementById("dpColDay");
    if (!backdrop || !inputEl || !yearCol || !monthCol || !dayCol || dpIsOpen) return;

    dpActiveInputEl = inputEl;
    const parsed = window.ZiWeiCore.parseSolarDate(inputEl.value)
      || window.ZiWeiCore.parseSolarDate(DEFAULT_BIRTH_DATE)
      || { year: 1995, month: 1, day: 1 };

    dpSelectedYear = parsed.year;
    dpSelectedMonth = parsed.month;
    dpSelectedDay = parsed.day;

    syncDayColumn(dpSelectedYear, dpSelectedMonth, dpSelectedDay);

    lastFocusedBeforeDatePicker = document.activeElement;
    if (typeof inputEl.blur === "function") inputEl.blur();

    // iOS Safari／LINE／IG WebView 皆相容之背景捲動鎖定（保留原本捲動位置）
    lockBodyScroll();

    dpIsOpen = true;
    backdrop.classList.add("is-open");
    backdrop.setAttribute("aria-hidden", "false");

    dpSyncingProgrammatically = true;
    requestAnimationFrame(() => {
      setColumnScrollIndex(yearCol, dpSelectedYear - PICKER_BEGIN_YEAR, false);
      setColumnScrollIndex(monthCol, dpSelectedMonth - 1, false);
      setColumnScrollIndex(dayCol, dpSelectedDay - 1, false);
      dpSyncingProgrammatically = false;
    });

    const confirmBtn = document.getElementById("datePickerConfirmBtn");
    if (confirmBtn) confirmBtn.focus({ preventScroll: true });
  }

  function closeDatePicker() {
    const backdrop = document.getElementById("datePickerBackdrop");
    if (!backdrop || !dpIsOpen) return;

    dpIsOpen = false;
    backdrop.classList.remove("is-open");
    backdrop.setAttribute("aria-hidden", "true");

    unlockBodyScroll();

    if (lastFocusedBeforeDatePicker && typeof lastFocusedBeforeDatePicker.focus === "function") {
      lastFocusedBeforeDatePicker.focus({ preventScroll: true });
    }
    dpActiveInputEl = null;
  }

  function confirmDatePicker() {
    const yearCol = document.getElementById("dpColYear");
    const monthCol = document.getElementById("dpColMonth");
    const dayCol = document.getElementById("dpColDay");
    const targetEl = dpActiveInputEl || document.getElementById("solarDate");
    if (!targetEl || !yearCol || !monthCol || !dayCol) {
      closeDatePicker();
      return;
    }

    const y = PICKER_BEGIN_YEAR + getClampedColumnIndex(yearCol);
    const m = 1 + getClampedColumnIndex(monthCol);
    const maxD = daysInSolarMonth(y, m);
    const d = Math.min(maxD, 1 + getClampedColumnIndex(dayCol));
    const formatted = `${y}-${pad2(m)}-${pad2(d)}`;
    targetEl.value = formatted;

    if (targetEl.id === "solarDate") {
      hasUserChartInteraction = true;
      hideFormError();
      syncBookingDefaultsFromChartForm();
    } else if (targetEl.id === "bookingBirthDate") {
      bookingDirty.birthDate = true;
      hideBookingError();
    }

    closeDatePicker();
  }

  function attachWheelTouchBoundaryGuard(colEl) {
    if (!colEl) return;
    let startY = 0;

    colEl.addEventListener("touchstart", (ev) => {
      if (ev.touches && ev.touches.length === 1) {
        startY = ev.touches[0].clientY;
      }
    }, { passive: true });

    colEl.addEventListener("touchmove", (ev) => {
      if (!ev.touches || ev.touches.length !== 1) return;
      const dy = ev.touches[0].clientY - startY;
      const maxScroll = colEl.scrollHeight - colEl.clientHeight;
      const atTop = colEl.scrollTop <= 0 && dy > 0;
      const atBottom = colEl.scrollTop >= maxScroll - 1 && dy < 0;
      if (atTop || atBottom) {
        ev.preventDefault();
      }
      ev.stopPropagation();
    }, { passive: false });
  }

  function attachDesktopMouseDrag(colEl) {
    if (!colEl) return;
    let pointerDown = false;
    let dragging = false;
    let activePointerId = null;
    let startY = 0;
    let startScrollTop = 0;

    colEl.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType !== "mouse" || ev.button !== 0) return;
      pointerDown = true;
      dragging = false;
      activePointerId = ev.pointerId;
      startY = ev.clientY;
      startScrollTop = colEl.scrollTop;
    });

    colEl.addEventListener("pointermove", (ev) => {
      if (!pointerDown) return;
      const dy = ev.clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) < 4) return;
        dragging = true;
        colEl.style.scrollSnapType = "none";
        try {
          colEl.setPointerCapture(activePointerId);
        } catch (e) {}
      }
      colEl.scrollTop = startScrollTop - dy;
    });

    const endDrag = () => {
      if (!pointerDown) return;
      pointerDown = false;
      if (!dragging) return;
      dragging = false;
      colEl.style.scrollSnapType = "";
      const idx = getClampedColumnIndex(colEl);
      setColumnScrollIndex(colEl, idx, true);
    };
    colEl.addEventListener("pointerup", endDrag);
    colEl.addEventListener("pointercancel", endDrag);
  }

  function initDatePicker() {
    const solarDateEl = document.getElementById("solarDate");
    const bookingDateEl = document.getElementById("bookingBirthDate");
    const backdrop = document.getElementById("datePickerBackdrop");
    const cancelBtn = document.getElementById("datePickerCancelBtn");
    const confirmBtn = document.getElementById("datePickerConfirmBtn");
    const yearCol = document.getElementById("dpColYear");
    const monthCol = document.getElementById("dpColMonth");
    const dayCol = document.getElementById("dpColDay");
    if (!solarDateEl) return;

    solarDateEl.value = DEFAULT_BIRTH_DATE;

    const triggerInputs = [solarDateEl, bookingDateEl].filter(Boolean);

    if (!backdrop || !yearCol || !monthCol || !dayCol) {
      triggerInputs.forEach((inp) => {
        inp.removeAttribute("readonly");
        inp.type = "date";
        inp.min = "1900-01-01";
        inp.max = "2099-12-31";
      });
      return;
    }

    const years = [];
    for (let y = PICKER_BEGIN_YEAR; y <= PICKER_END_YEAR; y++) years.push(y);
    const months = [];
    for (let m = 1; m <= 12; m++) months.push(m);

    buildWheelItems(yearCol, years, "年", 1995);
    buildWheelItems(monthCol, months, "月", 1);
    dpDayCount = 0;
    syncDayColumn(1995, 1, 1);

    backdrop.addEventListener("touchmove", (ev) => {
      if (!ev.target.closest || !ev.target.closest(".date-picker-col")) {
        ev.preventDefault();
      }
    }, { passive: false });

    const wireColumn = (colEl, onIndexChange) => {
      let rafId = null;
      let settleTimer = null;

      colEl.addEventListener("scroll", () => {
        if (rafId !== null) return;
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (dpSyncingProgrammatically) return;
          const idx = getClampedColumnIndex(colEl);
          updateColumnActiveClass(colEl, idx);
          if (settleTimer) clearTimeout(settleTimer);
          settleTimer = setTimeout(() => onIndexChange(idx), 70);
        });
      }, { passive: true });

      colEl.addEventListener("click", (ev) => {
        const item = ev.target.closest ? ev.target.closest(".date-picker-item") : null;
        if (!item) return;
        const idx = Array.prototype.indexOf.call(colEl.children, item);
        if (idx >= 0) {
          setColumnScrollIndex(colEl, idx, true);
          onIndexChange(idx);
        }
      });

      attachWheelTouchBoundaryGuard(colEl);
      attachDesktopMouseDrag(colEl);
    };

    wireColumn(yearCol, (idx) => {
      dpSelectedYear = PICKER_BEGIN_YEAR + idx;
      syncDayColumn(dpSelectedYear, dpSelectedMonth, dpSelectedDay);
    });
    wireColumn(monthCol, (idx) => {
      dpSelectedMonth = 1 + idx;
      syncDayColumn(dpSelectedYear, dpSelectedMonth, dpSelectedDay);
    });
    wireColumn(dayCol, (idx) => {
      dpSelectedDay = 1 + idx;
    });

    triggerInputs.forEach((inp) => {
      inp.addEventListener("click", () => openDatePicker(inp));
      inp.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          openDatePicker(inp);
        }
      });
    });

    if (cancelBtn) cancelBtn.addEventListener("click", closeDatePicker);
    if (confirmBtn) confirmBtn.addEventListener("click", confirmDatePicker);
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) closeDatePicker();
    });
  }

  function bindEvents() {
    const submitBtn = document.getElementById("submitChartBtn");
    if (submitBtn) {
      submitBtn.addEventListener("click", () => generateChart(true));
    }

    const chartGrid = document.getElementById("chartGrid");
    if (chartGrid) {
      chartGrid.addEventListener("click", (ev) => {
        if (Date.now() - lastMultiTouchTime < 450) return;
        const card = ev.target && ev.target.closest ? ev.target.closest(".palace-card") : null;
        if (!card || !chartGrid.contains(card)) return;
        const idx = parseInt(card.dataset.branchIdx, 10);
        if (!isNaN(idx)) inspectPalace(idx, "click");
      });
      chartGrid.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        const card = ev.target && ev.target.closest ? ev.target.closest(".palace-card") : null;
        if (!card || !chartGrid.contains(card)) return;
        ev.preventDefault();
        const idx = parseInt(card.dataset.branchIdx, 10);
        if (!isNaN(idx)) inspectPalace(idx, "keyboard");
      });
    }

    const turnstileRetryBtn = document.getElementById("turnstileRetryBtn");
    if (turnstileRetryBtn) {
      turnstileRetryBtn.addEventListener("click", retryLoadTurnstile);
    }

    const backBtn = document.getElementById("backToChartBtn");
    if (backBtn) {
      backBtn.addEventListener("click", scrollToChart);
    }

    const portalPlansBtn = document.getElementById("portalPlansBtn");
    if (portalPlansBtn) {
      portalPlansBtn.addEventListener("click", async () => {
        if (Date.now() - lastMultiTouchTime < 450) return;
        trackEvent("click_portal_plans", {
          hasSubmittedChart: hasSubmittedChart,
          detail: "header_portal"
        });
        const plansEl = document.getElementById("plansSection");
        if (!plansEl) return;
        if (plansEl.classList.contains("is-hidden") && plansLoadPromise) {
          await plansLoadPromise;
        }
        if (!plansEl.classList.contains("is-hidden")) {
          smoothScrollToElement(plansEl, 14, 650);
        }
      });
    }

    const portalBookingBtn = document.getElementById("portalBookingBtn");
    if (portalBookingBtn) {
      portalBookingBtn.addEventListener("click", () => {
        if (Date.now() - lastMultiTouchTime < 450) return;
        trackEvent("click_portal_booking", {
          hasSubmittedChart: hasSubmittedChart,
          detail: "header_portal"
        });
        const bookingEl = document.getElementById("bookingSection");
        if (bookingEl) {
          smoothScrollToElement(bookingEl, 14, 700);
        }
      });
    }

    const fortuneUnlockBtn = document.getElementById("fortuneUnlockBtn");
    if (fortuneUnlockBtn) {
      fortuneUnlockBtn.addEventListener("click", () => {
        if (Date.now() - lastMultiTouchTime < 450) return;
        hasClickedFortuneUnlock = true;
        trackEvent("click_fortune_unlock", {
          hasSubmittedChart: hasSubmittedChart,
          detail: "fortune_gate"
        });
        const controlPanelEl = document.getElementById("controlPanel");
        if (controlPanelEl) {
          smoothScrollToElement(controlPanelEl, 14, 700);
        }
      });
    }

    document.querySelectorAll("[data-open-privacy]").forEach((el) => {
      el.addEventListener("click", () => {
        const sourceTag = el.getAttribute("data-open-privacy") || "unknown";
        openPrivacyModal(sourceTag);
      });
    });

    const privacyIgLink = document.getElementById("privacyIgLink");
    if (privacyIgLink) {
      privacyIgLink.addEventListener("click", () => {
        trackEvent("click_privacy_ig", {
          hasSubmittedChart: hasSubmittedChart,
          detail: "privacy_modal",
          useBeacon: true
        });
      });
    }

    const closeBtn = document.getElementById("privacyModalCloseBtn");
    const confirmBtn = document.getElementById("privacyModalConfirmBtn");
    const backdrop = document.getElementById("privacyModalBackdrop");
    if (closeBtn) closeBtn.addEventListener("click", closePrivacyModal);
    if (confirmBtn) confirmBtn.addEventListener("click", closePrivacyModal);
    if (backdrop) {
      backdrop.addEventListener("click", (ev) => {
        if (ev.target === backdrop) closePrivacyModal();
      });

      backdrop.addEventListener("touchmove", (ev) => {
        if (!ev.target.closest || !ev.target.closest(".privacy-modal-body")) {
          ev.preventDefault();
        }
      }, { passive: false });

      const modalBody = backdrop.querySelector(".privacy-modal-body");
      if (modalBody) {
        let modalTouchStartY = 0;
        modalBody.addEventListener("touchstart", (ev) => {
          if (ev.touches && ev.touches.length === 1) {
            modalTouchStartY = ev.touches[0].clientY;
          }
        }, { passive: true });
        modalBody.addEventListener("touchmove", (ev) => {
          if (!ev.touches || ev.touches.length !== 1) return;
          const dy = ev.touches[0].clientY - modalTouchStartY;
          const maxScroll = modalBody.scrollHeight - modalBody.clientHeight;
          const atTop = modalBody.scrollTop <= 0 && dy > 0;
          const atBottom = maxScroll <= 0 || (modalBody.scrollTop >= maxScroll - 1 && dy < 0);
          if (atTop || atBottom) {
            ev.preventDefault();
          }
          ev.stopPropagation();
        }, { passive: false });
      }
    }

    const recordMultiTouch = (ev) => {
      if (ev.touches && ev.touches.length >= 2) {
        lastMultiTouchTime = Date.now();
      }
    };
    document.addEventListener("touchstart", recordMultiTouch, { passive: true });
    document.addEventListener("touchmove", recordMultiTouch, { passive: true });

    document.addEventListener("keydown", (ev) => {
      if (lightboxIsOpen) {
        const lightboxEl = document.getElementById("plansLightbox");
        if (ev.key === "Tab") {
          handleDialogTabTrap(ev, lightboxEl);
          return;
        }
        if (ev.key === "Escape") {
          closePlansLightbox();
          return;
        }
        if (ev.key === "ArrowLeft") {
          ev.preventDefault();
          scrollLightboxToSlide(lightboxActiveIdx - 1, false);
          return;
        }
        if (ev.key === "ArrowRight") {
          ev.preventDefault();
          scrollLightboxToSlide(lightboxActiveIdx + 1, false);
          return;
        }
      }
      if (dpIsOpen) {
        const dpDialog = document.querySelector("#datePickerBackdrop .date-picker-sheet");
        if (ev.key === "Tab") {
          handleDialogTabTrap(ev, dpDialog);
          return;
        }
        if (ev.key === "Escape") {
          closeDatePicker();
          return;
        }
      }
      if (privacyModalIsOpen) {
        const privacyDialog = document.querySelector("#privacyModalBackdrop .privacy-modal");
        if (ev.key === "Tab") {
          handleDialogTabTrap(ev, privacyDialog);
          return;
        }
        if (ev.key === "Escape") {
          closePrivacyModal();
        }
      }
    });

    let resizeRafId = null;
    let resizeDebounceTimer = null;
    const handleViewportUpdate = () => {
      if (lightboxIsOpen) {
        scrollLightboxToSlide(lightboxActiveIdx, true);
      }
      autoScaleChart();
      updateFloatingBackButton();
    };
    window.addEventListener("resize", () => {
      if (resizeRafId === null) {
        resizeRafId = requestAnimationFrame(() => {
          resizeRafId = null;
          autoScaleChart();
        });
      }
      if (resizeDebounceTimer !== null) clearTimeout(resizeDebounceTimer);
      resizeDebounceTimer = setTimeout(() => {
        resizeDebounceTimer = null;
        handleViewportUpdate();
      }, 120);
    }, { passive: true });
    window.addEventListener("orientationchange", () => {
      setTimeout(handleViewportUpdate, 150);
    });

    const cancelSmoothScroll = () => {
      if (currentScrollAnimId) {
        cancelAnimationFrame(currentScrollAnimId);
        currentScrollAnimId = null;
      }
    };
    window.addEventListener("wheel", cancelSmoothScroll, { passive: true });
    window.addEventListener("touchstart", cancelSmoothScroll, { passive: true });
    setupFloatingBackObserver();
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (window.StarAnalytics && typeof window.StarAnalytics.init === "function") {
      window.StarAnalytics.init({ endpoint: GAS_WEBAPP_URL });
    }
    initDatePicker();
    initPlansCarousel();
    initPlansLightbox();
    initBookingForm();
    bindEvents();
    renderTurnstileWidgetOnce();
    updateFloatingBackButton();
    generateChart(false);
  });
})();
