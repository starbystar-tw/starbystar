(function () {
  "use strict";

  const EVENT_LABELS = {
    page_view: "進站瀏覽",
    click_portal_plans: "點擊：方案介紹",
    click_portal_booking: "點擊：預約表單",
    click_fortune_unlock: "點擊：立即排盤解鎖",
    click_submit_chart: "點擊：一鍵排盤",
    click_palace_card: "點擊：命盤宮位",
    click_back_to_chart: "點擊：回到命盤",
    open_plans_lightbox: "放大方案圖片",
    booking_submit_error: "預約送出失敗",
    booking_submit_success: "預約送出成功",
    click_copy_serial: "點擊：複製預約序號",
    click_goto_ig: "點擊：前往 IG 私訊",
    click_booking_reset: "點擊：填寫另一筆預約",
    click_open_privacy: "點擊：隱私權條款",
    click_privacy_ig: "點擊：條款內 IG 連結"
  };

  const HIGH_PRIORITY_EVENTS = {
    booking_submit_error: true,
    booking_submit_success: true,
    click_copy_serial: true,
    click_goto_ig: true,
    click_booking_reset: true
  };

  const STORAGE_KEYS = {
    sid: "starbystar_anon_sid",
    seq: "starbystar_anon_seq",
    seen: "starbystar_anon_seen",
    palaces: "starbystar_anon_palaces",
    start: "starbystar_anon_start",
    src: "starbystar_anon_src"
  };

  const DEBOUNCE_WINDOW_MS = 350;
  const LOW_PRIORITY_EVENT_CAP = 35;
  const SESSION_EVENT_CAP = 40;
  const MAX_DEBUG_LOG_ENTRIES = 60;
  const BOT_UA_PATTERN = /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|whatsapp|headless/i;

  const memoryStorage = {};
  let initialized = false;
  let endpointUrl = "";
  let debugMode = false;
  let forceLiveMode = false;
  let isLocalHostEnv = false;
  let dryRunMode = true;
  let sessionId = "";
  let sessionSource = "direct";
  let sessionStartTs = 0;
  let lastEventKey = "";
  let lastEventTs = 0;
  const debugLog = [];
  let debugSeqCounter = 0;

  let debugPanelEl = null;
  let debugListEl = null;
  let debugCountEl = null;
  let debugBodyEl = null;
  let debugToggleBtn = null;
  let debugCollapsed = false;

  function storageGet(key) {
    try {
      if (window.sessionStorage) {
        const val = window.sessionStorage.getItem(key);
        if (val !== null) return val;
      }
    } catch (e) {}
    return Object.prototype.hasOwnProperty.call(memoryStorage, key)
      ? memoryStorage[key]
      : null;
  }

  function storageSet(key, value) {
    const strVal = String(value);
    memoryStorage[key] = strVal;
    try {
      if (window.sessionStorage) {
        window.sessionStorage.setItem(key, strVal);
      }
    } catch (e) {}
  }

  function sanitizeText(val, maxLen) {
    if (val === undefined || val === null) return "";
    return String(val)
      .replace(/[\r\n\t]+/g, " ")
      .trim()
      .slice(0, maxLen);
  }

  function detectLocalHost() {
    if (window.location.protocol === "file:") return true;
    const host = (window.location.hostname || "").toLowerCase();
    return (
      host === "" ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "0.0.0.0"
    );
  }

  function parseDebugParam() {
    try {
      const params = new URLSearchParams(window.location.search || "");
      const raw = (params.get("debug_analytics") || "").trim().toLowerCase();
      if (raw === "live") {
        return { debug: true, live: true };
      }
      if (raw === "1" || raw === "true") {
        return { debug: true, live: false };
      }
    } catch (e) {}
    return { debug: false, live: false };
  }

  function isBotUserAgent() {
    try {
      return BOT_UA_PATTERN.test(navigator.userAgent || "");
    } catch (e) {
      return false;
    }
  }

  function generateSessionId() {
    const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    let out = "s_";
    try {
      if (window.crypto && typeof window.crypto.getRandomValues === "function") {
        const bytes = new Uint8Array(12);
        window.crypto.getRandomValues(bytes);
        for (let i = 0; i < bytes.length; i++) {
          out += chars.charAt(bytes[i] % chars.length);
        }
        return out;
      }
    } catch (e) {}
    for (let i = 0; i < 12; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }

  function getOrCreateSessionId() {
    const existing = storageGet(STORAGE_KEYS.sid);
    if (existing && /^s_[a-z0-9]{8,28}$/i.test(existing)) {
      return existing;
    }
    const created = generateSessionId();
    storageSet(STORAGE_KEYS.sid, created);
    return created;
  }

  function getOrCreateSessionStart() {
    const raw = storageGet(STORAGE_KEYS.start);
    const parsed = parseInt(raw, 10);
    if (!isNaN(parsed) && parsed > 0) {
      return parsed;
    }
    const now = Date.now();
    storageSet(STORAGE_KEYS.start, String(now));
    return now;
  }

  function getNextSeq() {
    const raw = storageGet(STORAGE_KEYS.seq);
    const current = parseInt(raw, 10);
    const next = isNaN(current) || current < 0 ? 1 : current + 1;
    storageSet(STORAGE_KEYS.seq, String(next));
    return next;
  }

  function getCurrentSeqCount() {
    const raw = storageGet(STORAGE_KEYS.seq);
    const current = parseInt(raw, 10);
    return isNaN(current) || current < 0 ? 0 : current;
  }

  function checkAndMarkFirstEvent(eventName) {
    let seenList = [];
    const raw = storageGet(STORAGE_KEYS.seen);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) seenList = parsed;
      } catch (e) {
        seenList = [];
      }
    }
    const isFirst = seenList.indexOf(eventName) === -1;
    if (isFirst) {
      seenList.push(eventName);
      storageSet(STORAGE_KEYS.seen, JSON.stringify(seenList));
    }
    return isFirst;
  }

  function getTrackedPalacesList() {
    const raw = storageGet(STORAGE_KEYS.palaces);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function hasTrackedPalaceInSession(palaceName) {
    return getTrackedPalacesList().indexOf(palaceName) !== -1;
  }

  function markTrackedPalaceInSession(palaceName) {
    const list = getTrackedPalacesList();
    if (list.indexOf(palaceName) === -1) {
      list.push(palaceName);
      storageSet(STORAGE_KEYS.palaces, JSON.stringify(list));
    }
  }

  function detectDeviceType() {
    const width = window.innerWidth || (document.documentElement ? document.documentElement.clientWidth : 0) || 0;
    const ua = navigator.userAgent || "";
    const isTabletUa = /iPad|Tablet/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    const isMobileUa = /Mobi|Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);

    if (isTabletUa || (width >= 768 && width <= 1024 && (navigator.maxTouchPoints || 0) > 0)) {
      return "tablet";
    }
    if (width > 0 && width <= 767) {
      return "mobile";
    }
    if (isMobileUa) {
      return "mobile";
    }
    return "desktop";
  }

  function detectTrafficSource() {
    const saved = storageGet(STORAGE_KEYS.src);
    if (saved) return sanitizeText(saved, 80);

    let resolved = "direct";
    try {
      const params = new URLSearchParams(window.location.search || "");
      const utmSource = sanitizeText(params.get("utm_source"), 32).toLowerCase();
      if (utmSource) {
        const utmMedium = sanitizeText(params.get("utm_medium"), 20).toLowerCase();
        const utmCampaign = sanitizeText(params.get("utm_campaign"), 24).toLowerCase();
        const parts = [`utm:${utmSource}`];
        if (utmMedium) parts.push(utmMedium);
        if (utmCampaign) parts.push(utmCampaign);
        resolved = sanitizeText(parts.join("/"), 80);
      } else if (document.referrer) {
        const refHost = new URL(document.referrer).hostname.toLowerCase();
        const curHost = (window.location.hostname || "").toLowerCase();
        if (refHost && curHost && refHost === curHost) {
          resolved = "internal";
        } else if (refHost.indexOf("instagram.com") !== -1) {
          resolved = "instagram";
        } else if (refHost.indexOf("threads.net") !== -1 || refHost.indexOf("threads.com") !== -1) {
          resolved = "threads";
        } else if (refHost.indexOf("line.me") !== -1) {
          resolved = "line";
        } else if (refHost.indexOf("facebook.com") !== -1 || refHost.indexOf("fb.com") !== -1) {
          resolved = "facebook";
        } else if (refHost.indexOf("google.") !== -1) {
          resolved = "google";
        } else if (refHost) {
          resolved = sanitizeText(refHost, 60);
        }
      } else {
        const ua = navigator.userAgent || "";
        if (/Instagram/i.test(ua)) {
          resolved = "inapp_instagram";
        } else if (/Barcelona|Threads/i.test(ua)) {
          resolved = "inapp_threads";
        } else if (/Line\//i.test(ua)) {
          resolved = "inapp_line";
        } else if (/FBAN|FBAV/i.test(ua)) {
          resolved = "inapp_facebook";
        }
      }
    } catch (e) {
      resolved = "direct";
    }

    storageSet(STORAGE_KEYS.src, resolved);
    return resolved;
  }

  function getStatusLabel(status, statusDetail) {
    if (status === "dry_run") return "本機模擬（未寫入）";
    if (status === "pending") return "傳送中...";
    if (status === "sent_ok") return "已寫入試算表 ✓";
    if (status === "sent_beacon") return "已透過 Beacon 送出";
    if (status === "sent_fire_and_forget") return "已送出";
    if (status === "capped") return "達單次上限未送出";
    if (status === "backend_error") {
      return statusDetail ? `後端回傳異常：${statusDetail}` : "後端回傳異常";
    }
    if (status === "network_error") return "連線失敗";
    return status || "";
  }

  function renderDebugPanelEntries() {
    if (!debugMode || !debugListEl) return;
    if (debugCountEl) {
      debugCountEl.textContent = String(debugLog.length);
    }

    debugListEl.textContent = "";
    if (debugLog.length === 0) {
      const emptyEl = document.createElement("div");
      emptyEl.className = "analytics-debug-empty";
      emptyEl.textContent = "尚無事件紀錄";
      debugListEl.appendChild(emptyEl);
      return;
    }

    const frag = document.createDocumentFragment();
    for (let i = debugLog.length - 1; i >= 0; i--) {
      const entry = debugLog[i];
      const item = document.createElement("div");
      item.className = "analytics-debug-item";

      const rowTop = document.createElement("div");
      rowTop.className = "analytics-debug-item-top";

      const title = document.createElement("span");
      title.className = "analytics-debug-item-title";
      const label = EVENT_LABELS[entry.payload.event] || entry.payload.event;
      title.textContent = `#${entry.payload.seq} ${label} (${entry.payload.event})`;

      const badge = document.createElement("span");
      badge.className = `analytics-debug-status is-${entry.status}`;
      badge.textContent = getStatusLabel(entry.status, entry.statusDetail);

      rowTop.appendChild(title);
      rowTop.appendChild(badge);
      item.appendChild(rowTop);

      const metaParts = [
        `已排盤: ${entry.payload.hasSubmittedChart ? "是" : "否"}`,
        `首次: ${entry.payload.isFirst ? "是" : "否"}`,
        `裝置: ${entry.payload.deviceType}`,
        `${entry.payload.elapsedSec}s`
      ];
      const metaLine = document.createElement("div");
      metaLine.className = "analytics-debug-item-meta";
      metaLine.textContent = metaParts.join(" · ");
      item.appendChild(metaLine);

      if (entry.payload.detail) {
        const detailLine = document.createElement("div");
        detailLine.className = "analytics-debug-item-extra";
        detailLine.textContent = `detail: ${entry.payload.detail}`;
        item.appendChild(detailLine);
      }

      if (entry.payload.meta) {
        const extraLine = document.createElement("div");
        extraLine.className = "analytics-debug-item-extra";
        extraLine.textContent = `meta: ${entry.payload.meta}`;
        item.appendChild(extraLine);
      }

      frag.appendChild(item);
    }

    debugListEl.appendChild(frag);
  }

  function ensureDebugPanelMounted() {
    if (!debugMode || debugPanelEl) return;
    if (!document.body) return;

    const panel = document.createElement("aside");
    panel.className = "analytics-debug-panel";
    panel.id = "analyticsDebugPanel";
    panel.setAttribute("aria-label", "事件統計驗證面板");

    const header = document.createElement("div");
    header.className = "analytics-debug-header";

    const titleWrap = document.createElement("div");
    titleWrap.className = "analytics-debug-title-wrap";

    const heading = document.createElement("span");
    heading.className = "analytics-debug-title";
    heading.textContent = "事件統計驗證";

    const countSpan = document.createElement("span");
    countSpan.className = "analytics-debug-count";
    countSpan.textContent = "0";

    const modeBadge = document.createElement("span");
    modeBadge.className = `analytics-debug-mode ${dryRunMode ? "is-dry" : "is-live"}`;
    modeBadge.textContent = dryRunMode ? "本機模擬模式（不寫入正式表）" : "正式回傳模式";

    titleWrap.appendChild(heading);
    titleWrap.appendChild(countSpan);
    header.appendChild(titleWrap);

    const actions = document.createElement("div");
    actions.className = "analytics-debug-actions";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "analytics-debug-btn";
    clearBtn.textContent = "清空";
    clearBtn.addEventListener("click", () => {
      debugLog.length = 0;
      renderDebugPanelEntries();
    });

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "analytics-debug-btn";
    toggleBtn.textContent = "收合";
    toggleBtn.addEventListener("click", () => {
      debugCollapsed = !debugCollapsed;
      if (debugBodyEl) debugBodyEl.classList.toggle("is-collapsed", debugCollapsed);
      toggleBtn.textContent = debugCollapsed ? "展開" : "收合";
    });

    actions.appendChild(clearBtn);
    actions.appendChild(toggleBtn);
    header.appendChild(actions);

    const body = document.createElement("div");
    body.className = "analytics-debug-body";

    const infoBar = document.createElement("div");
    infoBar.className = "analytics-debug-info";
    infoBar.appendChild(modeBadge);

    const sidLine = document.createElement("div");
    sidLine.className = "analytics-debug-info-line";
    sidLine.textContent = `SID: ${sessionId} ｜ 來源: ${sessionSource}`;
    infoBar.appendChild(sidLine);

    const list = document.createElement("div");
    list.className = "analytics-debug-list";

    body.appendChild(infoBar);
    body.appendChild(list);

    panel.appendChild(header);
    panel.appendChild(body);
    document.body.appendChild(panel);

    debugPanelEl = panel;
    debugBodyEl = body;
    debugListEl = list;
    debugCountEl = countSpan;
    debugToggleBtn = toggleBtn;

    renderDebugPanelEntries();
  }

  function recordDebugEntry(payload, status, statusDetail) {
    debugSeqCounter += 1;
    const entry = {
      id: debugSeqCounter,
      timestamp: Date.now(),
      payload: Object.assign({}, payload),
      status: status,
      statusDetail: statusDetail || ""
    };
    debugLog.push(entry);
    if (debugLog.length > MAX_DEBUG_LOG_ENTRIES) {
      debugLog.shift();
    }
    if (debugMode) {
      ensureDebugPanelMounted();
      renderDebugPanelEntries();
    }
    return entry;
  }

  function updateDebugEntryStatus(entry, status, statusDetail) {
    if (!entry) return;
    entry.status = status;
    entry.statusDetail = statusDetail || "";
    if (debugMode) {
      renderDebugPanelEntries();
    }
  }

  function sendPayload(payload, options, debugEntry) {
    const opts = options || {};
    const bodyStr = JSON.stringify(payload);

    if (dryRunMode || !endpointUrl) {
      updateDebugEntryStatus(debugEntry, "dry_run", "");
      if (debugMode || isLocalHostEnv) {
        try {
          console.debug("[StarAnalytics][dry-run]", payload);
        } catch (e) {}
      }
      return;
    }

    if (debugMode) {
      try {
        console.debug("[StarAnalytics][send]", payload);
      } catch (e) {}
    }

    if (opts.useBeacon === true && !debugMode && typeof navigator.sendBeacon === "function") {
      try {
        const queued = navigator.sendBeacon(endpointUrl, bodyStr);
        if (queued) {
          updateDebugEntryStatus(debugEntry, "sent_beacon", "");
          return;
        }
      } catch (e) {}
    }

    if (typeof window.fetch !== "function") {
      updateDebugEntryStatus(debugEntry, "network_error", "fetch unavailable");
      return;
    }

    updateDebugEntryStatus(debugEntry, "pending", "");

    try {
      const promise = window.fetch(endpointUrl, {
        method: "POST",
        redirect: "follow",
        keepalive: true,
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: bodyStr
      });

      if (debugMode) {
        promise
          .then((res) => {
            if (!res || !res.ok) {
              updateDebugEntryStatus(
                debugEntry,
                "backend_error",
                res ? `HTTP ${res.status}` : "no response"
              );
              return;
            }
            return res
              .text()
              .then((text) => {
                let json = null;
                try {
                  json = JSON.parse(text);
                } catch (parseErr) {
                  json = null;
                }
                if (json && json.status === "success") {
                  updateDebugEntryStatus(debugEntry, "sent_ok", "");
                } else {
                  const errCode = json && (json.code || json.status || json.message)
                    ? sanitizeText(json.code || json.status || json.message, 32)
                    : "non-json";
                  updateDebugEntryStatus(debugEntry, "backend_error", errCode);
                }
              })
              .catch(() => {
                updateDebugEntryStatus(debugEntry, "backend_error", "read_error");
              });
          })
          .catch(() => {
            updateDebugEntryStatus(debugEntry, "network_error", "");
          });
      } else {
        promise.catch(() => {});
        updateDebugEntryStatus(debugEntry, "sent_fire_and_forget", "");
      }
    } catch (e) {
      updateDebugEntryStatus(debugEntry, "network_error", "");
    }
  }

  function track(eventName, options) {
    try {
      if (!initialized) return false;
      if (!Object.prototype.hasOwnProperty.call(EVENT_LABELS, eventName)) {
        if (debugMode) {
          console.warn("[StarAnalytics] Ignored unknown event:", eventName);
        }
        return false;
      }

      if (!debugMode && isBotUserAgent()) {
        return false;
      }

      const opts = options || {};
      const detail = sanitizeText(opts.detail, 64);
      const meta = sanitizeText(opts.meta, 120);
      const hasSubmittedChart = Boolean(opts.hasSubmittedChart);

      // 每個工作階段內，同一個命盤宮位只記錄 1 次，避免重複點擊耗盡配額
      if (eventName === "click_palace_card") {
        if (!detail || hasTrackedPalaceInSession(detail)) {
          if (debugMode && detail) {
            try {
              console.debug("[StarAnalytics][dedup-palace]", detail);
            } catch (e) {}
          }
          return false;
        }
      }

      const now = Date.now();
      const debounceKey = `${eventName}|${detail}`;
      if (debounceKey === lastEventKey && now - lastEventTs < DEBOUNCE_WINDOW_MS) {
        return false;
      }
      lastEventKey = debounceKey;
      lastEventTs = now;

      const currentCount = getCurrentSeqCount();
      const isHighPriority = Boolean(HIGH_PRIORITY_EVENTS[eventName]);
      const effectiveCap = isHighPriority ? SESSION_EVENT_CAP : LOW_PRIORITY_EVENT_CAP;
      if (currentCount >= effectiveCap) {
        const cappedPayload = {
          action: "track",
          sessionId: sanitizeText(sessionId, 32),
          event: eventName,
          seq: currentCount + 1,
          isFirst: false,
          hasSubmittedChart: hasSubmittedChart,
          detail: detail,
          meta: meta,
          deviceType: detectDeviceType(),
          source: sanitizeText(sessionSource, 80),
          elapsedSec: Math.max(0, Math.round((now - sessionStartTs) / 1000))
        };
        if (debugMode) {
          recordDebugEntry(cappedPayload, "capped", "");
        }
        return false;
      }

      const seq = getNextSeq();
      const isFirst = checkAndMarkFirstEvent(eventName);
      if (eventName === "click_palace_card") {
        markTrackedPalaceInSession(detail);
      }
      const payload = {
        action: "track",
        sessionId: sanitizeText(sessionId, 32),
        event: eventName,
        seq: seq,
        isFirst: isFirst,
        hasSubmittedChart: hasSubmittedChart,
        detail: detail,
        meta: meta,
        deviceType: detectDeviceType(),
        source: sanitizeText(sessionSource, 80),
        elapsedSec: Math.max(0, Math.round((now - sessionStartTs) / 1000))
      };

      const entry = recordDebugEntry(payload, dryRunMode ? "dry_run" : "pending", "");
      sendPayload(payload, opts, entry);
      return true;
    } catch (e) {
      return false;
    }
  }

  function init(options) {
    try {
      if (initialized) return;
      const opts = options || {};
      endpointUrl = typeof opts.endpoint === "string" ? opts.endpoint.trim() : "";

      isLocalHostEnv = detectLocalHost();
      const debugParams = parseDebugParam();
      debugMode = debugParams.debug;
      forceLiveMode = debugParams.live;
      dryRunMode = isLocalHostEnv && !forceLiveMode;

      sessionId = getOrCreateSessionId();
      sessionStartTs = getOrCreateSessionStart();
      sessionSource = detectTrafficSource();
      initialized = true;

      if (debugMode) {
        ensureDebugPanelMounted();
      }

      track("page_view", {
        hasSubmittedChart: false,
        detail: "initial_load"
      });
    } catch (e) {
      initialized = false;
    }
  }

  function getDebugLog() {
    return debugLog.map((entry) => ({
      id: entry.id,
      timestamp: entry.timestamp,
      status: entry.status,
      statusDetail: entry.statusDetail,
      payload: Object.assign({}, entry.payload)
    }));
  }

  function getSessionId() {
    return sessionId;
  }

  window.StarAnalytics = {
    init: init,
    track: track,
    getDebugLog: getDebugLog,
    getSessionId: getSessionId
  };
})();
