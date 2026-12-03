const IMAGE_HOST = "ihcupload-bkk.s3.ap-southeast-7.amazonaws.com";
const MAX_IMAGE_SIZE = 16 * 1024 * 1024;
const ZAAPI_TAB_STORAGE_KEY = "lastZaapiTabId";
const AUTO_RELOAD_STORAGE_KEY = "lastAutoReloadAt";
const AUTO_RELOAD_INTERVAL_MS = 3 * 60 * 60 * 1000;
const RELOAD_TIMEOUT_MS = 20000;
const MATCHING_URL_PATTERNS = [
  "https://ihavecpu.com/*",
  "https://www.ihavecpu.com/*",
  "https://admeta.me/*",
  "https://app.zaapi.com/*"
];

function isAdmetaSpecBuilderUrl(url) {
  return /^https:\/\/admeta\.me\/(?:admin\/)?spec-builder(?:-v\d+)?(?:\/|\?|$|#)/i.test(url || "");
}

function isAdmetaPlatformCalcUrl(url) {
  return /^https:\/\/admeta\.me\/(?:admin\/)?(?:platform\/calculator|calculator|platform-calculator)(?:\/|\?|$|#)/i.test(url || "");
}

function isIhavecpuProductPageUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl) return false;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "https:" || !/^(?:www\.)?ihavecpu\.com$/i.test(url.hostname)) return false;
    if (!/^\/product\/[^/?#]+/i.test(url.pathname)) return false;
    return !/^\/product\/(?:search|category|categories|brand|brands|tag|tags|list|all|promotion|promotions|compare)(?:\/|$)/i.test(url.pathname);
  } catch {
    return false;
  }
}

let lastZaapiTabId = null;
let zaapiInteractionSequence = 0;
let latestZaapiInteraction = 0;
let autoReloadPromise = null;

async function rememberZaapiTab(tabId, sequence) {
  if (!tabId) return;
  let tab;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch (error) {
    if (lastZaapiTabId === tabId) lastZaapiTabId = null;
    console.warn("Could not remember the active Zaapi tab:", error);
    return;
  }
  if (!/^https:\/\/app\.zaapi\.com\//i.test(tab.url || "") || sequence < latestZaapiInteraction) return;
  latestZaapiInteraction = sequence;
  lastZaapiTabId = tabId;
  try {
    await chrome.storage.session.set({ [ZAAPI_TAB_STORAGE_KEY]: tabId });
  } catch (error) {
    console.warn("Could not persist the active Zaapi tab; using the in-memory value:", error);
  }
}

chrome.tabs.onActivated.addListener(({ tabId }) => {
  rememberZaapiTab(tabId, ++zaapiInteractionSequence);
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  const sequence = ++zaapiInteractionSequence;
  chrome.tabs.query({ active: true, windowId }).then(([tab]) => {
    if (tab?.id) return rememberZaapiTab(tab.id, sequence);
    return undefined;
  }).catch((error) => console.warn("Could not inspect the focused window:", error));
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (lastZaapiTabId !== tabId) return;
  lastZaapiTabId = null;
  chrome.storage.session.remove(ZAAPI_TAB_STORAGE_KEY).catch((error) =>
    console.warn("Could not clear the closed Zaapi tab:", error)
  );
});

function detectImageMimeType(bytes, headerType = "", pathname = "") {
  if (bytes && bytes.length >= 12) {
    if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
      return "image/jpeg";
    }
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) {
      return "image/png";
    }
    if (
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
      return "image/webp";
    }
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
      return "image/gif";
    }
    if (bytes[0] === 0x42 && bytes[1] === 0x4D) {
      return "image/bmp";
    }
    if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      return "image/avif";
    }
  }

  if (bytes && bytes.length > 0) {
    let firstNonSpace = 0;
    while (firstNonSpace < Math.min(bytes.length, 64) && bytes[firstNonSpace] <= 0x20) {
      firstNonSpace++;
    }
    if (bytes[firstNonSpace] === 0x3C) {
      const headStr = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(0, 256));
      if (/<svg[\s>]/i.test(headStr)) {
        return "image/svg+xml";
      }
      return "";
    }
  }

  const cleanHeader = String(headerType || "").split(";")[0].trim().toLowerCase();
  if (cleanHeader === "image/jpg" || cleanHeader === "image/pjpeg") return "image/jpeg";
  if (cleanHeader.startsWith("image/")) return cleanHeader;

  const lowerPath = String(pathname || "").toLowerCase();
  if (/\.(?:jpe?g|jfif)(?:$|\?)/i.test(lowerPath)) return "image/jpeg";
  if (/\.png(?:$|\?)/i.test(lowerPath)) return "image/png";
  if (/\.webp(?:$|\?)/i.test(lowerPath)) return "image/webp";
  if (/\.gif(?:$|\?)/i.test(lowerPath)) return "image/gif";
  if (/\.avif(?:$|\?)/i.test(lowerPath)) return "image/avif";
  if (/\.bmp(?:$|\?)/i.test(lowerPath)) return "image/bmp";

  if (
    bytes &&
    bytes.length > 64 &&
    (cleanHeader === "application/octet-stream" || cleanHeader === "binary/octet-stream" || !cleanHeader)
  ) {
    return "image/jpeg";
  }

  return "";
}

function isAllowedImageHost(hostname) {
  const h = String(hostname || "").toLowerCase();
  return (
    h === IMAGE_HOST ||
    h === "ihavecpu.com" ||
    h === "www.ihavecpu.com" ||
    h.endsWith(".ihavecpu.com") ||
    h.endsWith(".amazonaws.com")
  );
}

async function fetchProductImage(urlOrUrls) {
  const candidates = Array.isArray(urlOrUrls)
    ? urlOrUrls.filter((u) => typeof u === "string" && u.trim())
    : (typeof urlOrUrls === "string" && urlOrUrls.trim() ? [urlOrUrls.trim()] : []);
  if (!candidates.length) {
    throw new Error("ไม่พบรูปสินค้า");
  }

  let lastError = null;
  for (const rawUrl of candidates) {
    try {
      const imageUrl = new URL(rawUrl);
      if (imageUrl.protocol !== "https:" || !isAllowedImageHost(imageUrl.hostname)) {
        throw new Error("โดเมนรูปภาพไม่ได้รับอนุญาต");
      }

      const response = await fetch(imageUrl.href, { credentials: "omit" });
      if (!response.ok) throw new Error(`ดาวน์โหลดรูปสินค้าไม่สำเร็จ (${response.status})`);

      const buffer = await response.arrayBuffer();
      if (buffer.byteLength > MAX_IMAGE_SIZE) throw new Error("รูปสินค้ามีขนาดใหญ่เกินไป");
      if (buffer.byteLength < 16) throw new Error("ไฟล์รูปสินค้าว่างเปล่า");

      const bytes = new Uint8Array(buffer);
      const headerType = response.headers.get("content-type") || "";
      const mimeType = detectImageMimeType(bytes, headerType, imageUrl.pathname);
      if (!mimeType) {
        throw new Error("ไฟล์ที่พบไม่ใช่รูปภาพ");
      }

      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
      }
      return `data:${mimeType};base64,${btoa(binary)}`;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("ดึงรูปสินค้าไม่สำเร็จ");
}

function reloadTabAndWait(tabId, timeoutMs = RELOAD_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let timer = null;
    let onUpdatedListener = null;
    let onRemovedListener = null;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (onUpdatedListener) chrome.tabs.onUpdated.removeListener(onUpdatedListener);
      if (onRemovedListener) chrome.tabs.onRemoved.removeListener(onRemovedListener);
    };

    timer = setTimeout(() => {
      cleanup();
      console.warn(`Tab ${tabId} reload timed out after ${timeoutMs}ms`);
      resolve({ tabId, status: "timeout" });
    }, timeoutMs);

    onUpdatedListener = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === "complete") {
        cleanup();
        resolve({ tabId, status: "complete" });
      }
    };

    onRemovedListener = (removedTabId) => {
      if (removedTabId === tabId) {
        cleanup();
        resolve({ tabId, status: "removed" });
      }
    };

    chrome.tabs.onUpdated.addListener(onUpdatedListener);
    chrome.tabs.onRemoved.addListener(onRemovedListener);

    chrome.tabs.reload(tabId).catch((error) => {
      cleanup();
      console.warn(`Could not reload tab ${tabId}:`, error);
      resolve({ tabId, status: "error", error });
    });
  });
}

function navigateTabAndWait(tabId, url, timeoutMs = RELOAD_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let timer = null;
    let onUpdatedListener = null;
    let onRemovedListener = null;

    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (onUpdatedListener) chrome.tabs.onUpdated.removeListener(onUpdatedListener);
      if (onRemovedListener) chrome.tabs.onRemoved.removeListener(onRemovedListener);
    };

    timer = setTimeout(() => {
      cleanup();
      console.warn(`Tab ${tabId} navigation timed out after ${timeoutMs}ms`);
      resolve({ tabId, status: "timeout" });
    }, timeoutMs);

    onUpdatedListener = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === "complete") {
        cleanup();
        resolve({ tabId, status: "complete" });
      }
    };

    onRemovedListener = (removedTabId) => {
      if (removedTabId === tabId) {
        cleanup();
        resolve({ tabId, status: "removed" });
      }
    };

    chrome.tabs.onUpdated.addListener(onUpdatedListener);
    chrome.tabs.onRemoved.addListener(onRemovedListener);

    chrome.tabs.update(tabId, { url }).catch((error) => {
      cleanup();
      console.warn(`Could not navigate tab ${tabId}:`, error);
      resolve({ tabId, status: "error", error });
    });
  });
}

async function checkTabUnsavedInput(tab) {
  try {
    const response = await Promise.race([
      chrome.tabs.sendMessage(tab.id, { type: "CHECK_UNSAVED_INPUT" }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 1500))
    ]);
    return {
      hasUnsaved: Boolean(response?.hasUnsaved),
      name: response?.title || tab.title || "หน้าเว็บ"
    };
  } catch {
    return { hasUnsaved: false, name: tab.title || "หน้าเว็บ" };
  }
}

async function performAutoReload(feedbackTabId, options = {}) {
  const { resetAdmetaUrl = false, customStatusMessage = "", excludeTabId = null } = options;
  let matchingTabs = [];
  try {
    matchingTabs = await chrome.tabs.query({ url: MATCHING_URL_PATTERNS });
  } catch (error) {
    console.warn("Could not query matching tabs for auto-reload:", error);
    return;
  }

  matchingTabs = matchingTabs.filter((tab) => {
    if (excludeTabId && tab.id === excludeTabId) return false;
    const url = tab.url || "";
    return (
      /^https:\/\/(www\.)?ihavecpu\.com\//i.test(url) ||
      /^https:\/\/admeta\.me\/admin\/spec-builder-v2/i.test(url) ||
      /^https:\/\/app\.zaapi\.com\//i.test(url)
    );
  });

  if (!matchingTabs.length) {
    try {
      await chrome.storage.local.set({ [AUTO_RELOAD_STORAGE_KEY]: Date.now() });
    } catch (error) {
      console.warn("Could not record lastAutoReloadAt:", error);
    }
    return;
  }

  const skippedNames = [];
  const tabsToReload = [];

  for (const tab of matchingTabs) {
    const check = await checkTabUnsavedInput(tab);
    if (check.hasUnsaved) {
      skippedNames.push(check.name);
    } else {
      tabsToReload.push(tab);
    }
  }

  if (tabsToReload.length > 0) {
    await Promise.all(
      tabsToReload.map((tab) => {
        const url = tab.url || "";
        if (
          resetAdmetaUrl &&
          /^https:\/\/admeta\.me\/admin\/spec-builder-v2/i.test(url) &&
          !/^https:\/\/admeta\.me\/admin\/spec-builder-v2\/?$/i.test(url)
        ) {
          return navigateTabAndWait(tab.id, "https://admeta.me/admin/spec-builder-v2", RELOAD_TIMEOUT_MS);
        }
        return reloadTabAndWait(tab.id, RELOAD_TIMEOUT_MS);
      })
    );
    await delay(900);
  }

  try {
    await chrome.storage.local.set({ [AUTO_RELOAD_STORAGE_KEY]: Date.now() });
  } catch (error) {
    console.warn("Could not record lastAutoReloadAt:", error);
  }

  const targetTabId = feedbackTabId || (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.id;
  if (targetTabId) {
    if (skippedNames.length > 0) {
      await showTabStatus(
        targetTabId,
        `ข้ามการรีโหลดบางหน้าเพราะมีข้อความที่ยังไม่ได้ส่ง: ${skippedNames.join(", ")} กรุณาส่งหรือลบข้อความก่อน แล้วรีโหลดเอง`,
        true
      );
    } else if (tabsToReload.length > 0) {
      await showTabStatus(
        targetTabId,
        customStatusMessage || "รีโหลดหน้าที่เกี่ยวข้องแล้ว เนื่องจากเป็นการใช้งานครั้งแรกในรอบ 3 ชั่วโมง",
        false
      );
    }
  }
}

async function ensureFreshPagesBeforeAction(feedbackTabId) {
  if (autoReloadPromise) {
    try {
      await autoReloadPromise;
    } catch (error) {
      console.warn("Waiting for auto-reload cycle failed:", error);
    }
    return;
  }

  try {
    const stored = await chrome.storage.local.get({ [AUTO_RELOAD_STORAGE_KEY]: 0 });
    const lastAt = Number(stored[AUTO_RELOAD_STORAGE_KEY]) || 0;
    const now = Date.now();
    if (lastAt > 0 && now - lastAt < AUTO_RELOAD_INTERVAL_MS) {
      return;
    }

    autoReloadPromise = performAutoReload(feedbackTabId, { resetAdmetaUrl: true });
    await autoReloadPromise;
  } catch (error) {
    console.warn("Auto-reload check encountered an error:", error);
  } finally {
    autoReloadPromise = null;
  }
}

async function resetAllRelatedPages(feedbackTabId, excludeTabId = null) {
  if (autoReloadPromise) {
    try {
      await autoReloadPromise;
    } catch (error) {
      console.warn("Waiting for existing reload cycle failed:", error);
    }
    return;
  }

  try {
    autoReloadPromise = performAutoReload(feedbackTabId, {
      resetAdmetaUrl: true,
      excludeTabId,
      customStatusMessage: "รีเซ็ตหน้าเว็บทั้ง 3 อัตโนมัติแล้ว กำลังทำงานต่อ..."
    });
    await autoReloadPromise;
  } catch (error) {
    console.warn("Auto-reset on error encountered an issue:", error);
  } finally {
    autoReloadPromise = null;
  }
}

async function runWithAutoResetRetry(feedbackTabId, actionFn) {
  activeOperationsCount++;
  try {
    return await _runWithAutoResetRetryImpl(feedbackTabId, actionFn);
  } finally {
    activeOperationsCount = Math.max(0, activeOperationsCount - 1);
  }
}

async function _runWithAutoResetRetryImpl(feedbackTabId, actionFn) {
  await ensureFreshPagesBeforeAction(feedbackTabId);
  try {
    return await actionFn(false);
  } catch (firstError) {
    const msg = firstError?.message || "";
    if (/เปิดหน้า Zaapi ให้แล้ว|ยังไม่มีสินค้าให้เตรียม/.test(msg)) {
      throw firstError;
    }
    console.warn("Action encountered an issue; auto-resetting all 3 websites and continuing:", firstError);
    if (feedbackTabId) {
      await showTabStatus(
        feedbackTabId,
        "พบข้อขัดข้อง กำลังรีเซ็ตหน้าเว็บทั้ง 3 อัตโนมัติแล้วทำต่อจนได้ผลลัพธ์...",
        false
      );
    }
    await resetAllRelatedPages(feedbackTabId);
    return await actionFn(true);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  resetAllRelatedPages(null).catch((error) =>
    console.warn("Initial auto-reload on install/update failed:", error)
  );
});

chrome.runtime.onStartup.addListener(() => {
  resetAllRelatedPages(null).catch((error) =>
    console.warn("Initial auto-reload on browser startup failed:", error)
  );
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "ZAAPI_TAB_INTERACTED") {
    if (sender.tab?.id) {
      rememberZaapiTab(sender.tab.id, ++zaapiInteractionSequence);
    }
    sendResponse({ ok: true });
    return;
  }

  if (message?.type === "RESET_ALL_PAGES_ONLY") {
    resetAllRelatedPages(sender.tab?.id, message.excludeSender ? sender.tab?.id : null)
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }

  if (message?.type === "RECORD_USER_ACTION") {
    recordUsageAction(message.action || "คลิกใช้งาน", message.details || "");
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === "PREPARE_ADMETA_COPY_ONLY") {
    if (!/^https:\/\/(www\.)?ihavecpu\.com\/diy\/share\/[^/]+/i.test(sender.url || "")) {
      sendResponse({ error: "คำขอคำนวณสเป็ค DIY มาจากหน้าที่ไม่ได้รับอนุญาต" });
      return;
    }
    recordUsageAction("คัดลอกสเป็ค DIY (AdMeta)");
    runWithAutoResetRetry(sender.tab?.id, () => prepareAdmetaCopyOnly(sender.tab?.id))
      .then((result) => {
        sendResponse(result);
      })
      .catch((error) => {
        sendResponse({ error: error.message || "คำนวณใน AdMeta ไม่สำเร็จ" });
        showTabStatus(sender.tab?.id, error.message || "คำนวณใน AdMeta ไม่สำเร็จ", true);
      });
    return true;
  }

  if (message?.type === "PREPARE_ADMETA_ZAAPI") {
    if (!/^https:\/\/(www\.)?ihavecpu\.com\/diy\/share\/[^/]+/i.test(sender.url || "")) {
      sendResponse({ error: "คำขอคำนวณสเป็ค DIY มาจากหน้าที่ไม่ได้รับอนุญาต" });
      return;
    }
    recordUsageAction("คำนวณสเป็คใน AdMeta");
    runWithAutoResetRetry(sender.tab?.id, () => prepareAdmetaZaapi(sender.tab?.id))
      .then((result) => {
        sendResponse(result);
        const specNumber = result.specNumber ? ` (${result.specNumber})` : "";
        const resetStatus = result.resetError ? ` แต่รีเซ็ต AdMeta ไม่สำเร็จ: ${result.resetError}` : " และรีเซ็ต AdMeta แล้ว";
        const statusText = `คำนวณสเป็คใน AdMeta${specNumber} ใส่ข้อความใน Zaapi${resetStatus} — ยังไม่ส่ง`;
        if (result.zaapiTabId) {
          showTabStatus(result.zaapiTabId, statusText);
        }
        if (sender.tab?.id && sender.tab.id !== result.zaapiTabId) {
          showTabStatus(sender.tab.id, statusText);
        }
      })
      .catch((error) => {
        sendResponse({ error: error.message || "คำนวณใน AdMeta แล้วใส่ข้อความใน Zaapi ไม่สำเร็จ" });
        showTabStatus(sender.tab?.id, error.message || "คำนวณใน AdMeta แล้วใส่ข้อความใน Zaapi ไม่สำเร็จ", true);
      });
    return true;
  }

  if (message?.type === "OPEN_PROMO_SET_FOR_UPGRADE") {
    const senderPageUrl = sender.tab?.url || sender.url || "";
    if (!isIhavecpuProductPageUrl(senderPageUrl)) {
      sendResponse({ error: "คำขอเปิดเซ็ตโปรมาจากหน้าที่ไม่ได้รับอนุญาต" });
      return;
    }
    recordUsageAction("เปิดเซ็ตโปรใน AdMeta");
    openPromoSetForUpgrade(message.searchTerm)
      .then((result) => {
        sendResponse(result);
        if (sender.tab?.id) {
          showTabStatus(sender.tab.id, `ค้นหาและเลือกเซ็ต ${message.searchTerm} ใน AdMeta แล้ว — เลือกชิ้นส่วนเพื่ออัปเกรดและคำนวณราคาได้เลย`);
        }
      })
      .catch((error) => {
        sendResponse({ error: error.message || "เปิดเซ็ตโปรใน AdMeta เพื่ออัปเกรดไม่สำเร็จ" });
        showTabStatus(sender.tab?.id, error.message || "เปิดเซ็ตโปรใน AdMeta เพื่ออัปเกรดไม่สำเร็จ", true);
      });
    return true;
  }

  if (message?.type === "OPEN_PLATFORM_CALCULATOR") {
    if (!/^https:\/\/(www\.)?ihavecpu\.com\//i.test(sender.url || "")) {
      sendResponse({ error: "คำขอเปิดหน้าคำนวณราคาแพลตฟอร์มมาจากหน้าที่ไม่ได้รับอนุญาต" });
      return;
    }
    recordUsageAction("เปิดคำนวณราคาแพลตฟอร์ม");
    openAndAddPlatformCalculatorItem({
      kind: message.kind,
      title: message.title || "",
      diyUrl: message.diyUrl || "",
      resetFirst: Boolean(message.resetFirst)
    })
      .then((result) => {
        sendResponse(result);
      })
      .catch((error) => {
        sendResponse({ error: error.message || "เปิดหน้าคำนวณราคาแพลตฟอร์มใน AdMeta ไม่สำเร็จ" });
        if (sender.tab?.id) {
          showTabStatus(sender.tab.id, error.message || "เปิดหน้าคำนวณราคาแพลตฟอร์มใน AdMeta ไม่สำเร็จ", true);
        }
      });
    return true;
  }

  if (message?.type === "OPEN_PLATFORM_CALC_WITH_SPEC_DATA") {
    recordUsageAction("ส่งสเปกไปคำนวณราคาแพลตฟอร์ม");
    openPlatformCalculatorWithSpecData(message.data || {})
      .then((result) => {
        sendResponse(result);
      })
      .catch((error) => {
        sendResponse({ error: error.message || "ส่งข้อมูลไปยังหน้าคำนวณราคาแพลตฟอร์มไม่สำเร็จ" });
        if (sender.tab?.id) {
          showTabStatus(sender.tab.id, error.message || "ส่งข้อมูลไปยังหน้าคำนวณราคาแพลตฟอร์มไม่สำเร็จ", true);
        }
      });
    return true;
  }

  if (message?.type === "OPEN_SALE_ORDER_WITH_SPEC_DATA") {
    recordUsageAction("ลงเครื่องลูกค้าหน้าร้านจากสเปก");
    openSaleOrderWithSpecData(message.data || {})
      .then((result) => {
        sendResponse(result);
      })
      .catch((error) => {
        sendResponse({ error: error.message || "ส่งข้อมูลไปยังหน้าขายหน้าร้านไม่สำเร็จ" });
        if (sender.tab?.id) {
          showTabStatus(sender.tab.id, error.message || "ส่งข้อมูลไปยังหน้าขายหน้าร้านไม่สำเร็จ", true);
        }
      });
    return true;
  }

  if (message?.type === "OPEN_SALE_ORDER_WITH_DIY_DATA") {
    recordUsageAction("ลงเครื่องลูกค้าหน้าร้านจาก DIY");
    openSaleOrderWithDIYData(message.data || {})
      .then((result) => {
        sendResponse(result);
      })
      .catch((error) => {
        sendResponse({ error: error.message || "ส่งข้อมูล DIY ไปยังหน้าขายหน้าร้านไม่สำเร็จ" });
        if (sender.tab?.id) {
          showTabStatus(sender.tab.id, error.message || "ส่งข้อมูล DIY ไปยังหน้าขายหน้าร้านไม่สำเร็จ", true);
        }
      });
    return true;
  }

  if (message?.type === "SEARCH_ADMETA_SPEC") {
    recordUsageAction("ค้นหาสเป็คใน AdMeta");
    searchSpecInAdmetaTab(message.searchTerm)
      .then((result) => {
        sendResponse(result);
        if (sender.tab?.id) {
          const msgText = result?.loadedFromHistory
            ? `เปิดประวัติและโหลดสเปก "${result.searchTerm || message.searchTerm}" ใน AdMeta แล้ว`
            : `ค้นหา "${message.searchTerm}" ใน AdMeta แล้ว`;
          showTabStatus(sender.tab.id, msgText);
        }
      })
      .catch((error) => {
        sendResponse({ error: error.message || "ค้นหาสเป็คใน AdMeta ไม่สำเร็จ" });
        if (sender.tab?.id) {
          showTabStatus(sender.tab.id, error.message || "ค้นหาสเป็คใน AdMeta ไม่สำเร็จ", true);
        }
      });
    return true;
  }

  if (message?.type === "PREPARE_ZAAPI_TEXT") {
    if (!/^https:\/\/(www\.)?ihavecpu\.com\/diy\/share\/[^/]+/i.test(sender.url || "")) {
      sendResponse({ error: "คำขอส่งข้อความสเป็ค DIY มาจากหน้าที่ไม่ได้รับอนุญาต" });
      return;
    }
    recordUsageAction("ใส่ราคาและลิงก์ DIY ใน Zaapi");
    runWithAutoResetRetry(sender.tab?.id, () => prepareZaapiText(message.text))
      .then((result) => {
        sendResponse(result);
        if (sender.tab?.id) {
          showTabStatus(sender.tab.id, "ใส่ราคาและลิงก์สเป็ค DIY ในช่องแชตแล้ว — ไม่ได้แนบรูปและยังไม่ส่ง");
        }
      })
      .catch((error) => {
        sendResponse({ error: error.message || "ใส่ราคาและลิงก์ใน Zaapi ไม่สำเร็จ" });
        showTabStatus(sender.tab?.id, error.message || "ใส่ราคาและลิงก์ใน Zaapi ไม่สำเร็จ", true);
      });
    return true;
  }

  if (message?.type === "FETCH_PRODUCT_IMAGE") {
    if (!/^https:\/\/(www\.)?ihavecpu\.com\//i.test(sender.url || "")) {
      sendResponse({ error: "คำขอรูปภาพมาจากเว็บไซต์ที่ไม่ได้รับอนุญาต" });
      return;
    }

    fetchProductImage(message.url)
      .then((dataUrl) => sendResponse({ dataUrl }))
      .catch((error) => sendResponse({ error: error.message || "ดึงรูปสินค้าไม่สำเร็จ" }));
    return true;
  }

  if (message?.type === "SEARCH_IHAVECPU_FROM_ZAAPI") {
    if (!/^https:\/\/app\.zaapi\.com\//i.test(sender.url || "")) {
      sendResponse({ error: "คำขอค้นหามาจากเว็บไซต์ที่ไม่ได้รับอนุญาต" });
      return;
    }
    recordUsageAction("ค้นหาสินค้า iHAVECPU จาก Zaapi");
    searchIhavecpuFromZaapi(message.keyword)
      .then((result) => sendResponse(result))
      .catch((error) => {
        sendResponse({ error: error.message || "ค้นหาสินค้าใน iHAVECPU ไม่สำเร็จ" });
      });
    return true;
  }

  if (message?.type !== "PREPARE_ZAAPI_PRODUCT") return;
  if (!/^https:\/\/(www\.)?ihavecpu\.com\//i.test(sender.url || "")) {
    sendResponse({ error: "คำขอทำงานกับ Zaapi มาจากเว็บไซต์ที่ไม่ได้รับอนุญาต" });
    return;
  }
  recordUsageAction("คัดลอกสินค้าพร้อมรูป");

  runWithAutoResetRetry(sender.tab?.id, async (isRetry) => {
    const payload = isRetry && sender.tab?.id ? await getProductData(sender.tab.id).catch(() => message) : message;
    return prepareZaapiProduct(payload);
  })
    .then((result) => {
      sendResponse(result);
      if (sender.tab?.id) {
        showTabStatus(sender.tab.id, "ใส่ข้อความและแนบรูปในแชตแล้ว ตรวจสอบแล้วกดส่งเองได้เลย (ยังไม่ส่ง)");
      }
    })
    .catch((error) => {
      sendResponse({ error: error.message || "เตรียมข้อความและรูปใน Zaapi ไม่สำเร็จ" });
      showTabStatus(sender.tab?.id, error.message || "เตรียมข้อความและรูปใน Zaapi ไม่สำเร็จ", true);
    });
  return true;
});

async function getZaapiTab() {
  const tabs = await chrome.tabs.query({ url: "https://app.zaapi.com/*" });
  if (!tabs.length) return null;

  const inMemoryRecent = tabs.find((tab) => tab.id === lastZaapiTabId);
  if (inMemoryRecent) return inMemoryRecent;

  let storedTabId = null;
  try {
    const stored = await chrome.storage.session.get({ [ZAAPI_TAB_STORAGE_KEY]: null });
    storedTabId = stored[ZAAPI_TAB_STORAGE_KEY];
    lastZaapiTabId = storedTabId;
  } catch (error) {
    console.warn("Could not read the last-used Zaapi tab:", error);
  }

  const recentlyUsed = tabs.find((tab) => tab.id === storedTabId);
  if (recentlyUsed) return recentlyUsed;

  const [focusedTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const activeZaapiTab = tabs.find((tab) => tab.id === focusedTab?.id);
  if (activeZaapiTab) return activeZaapiTab;

  const sortedByAccess = [...tabs].sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  return sortedByAccess[0];
}

async function verifyZaapiTab(tab) {
  if (!tab?.id) throw new Error("ไม่พบแท็บ Zaapi กรุณาเปิดห้องแชตไว้ก่อน");
  const currentTab = await chrome.tabs.get(tab.id);
  if (!/^https:\/\/app\.zaapi\.com\//i.test(currentTab.url || "")) {
    throw new Error("แท็บ Zaapi เปลี่ยนหน้าแล้ว กรุณาเลือกห้องแชตใน Zaapi แล้วลองอีกครั้ง");
  }
  if (/\/device-limit-logout(?:\/|$)|\/login(?:\/|$)/i.test(new URL(currentTab.url).pathname)) {
    throw new Error("แท็บ Zaapi ยังไม่พร้อมใช้งาน กรุณาเข้าสู่ระบบหรือแก้ปัญหาจำนวนอุปกรณ์ แล้วเปิดห้องแชตก่อนลองอีกครั้ง");
  }
  return currentTab;
}

async function showTabStatus(tabId, message, isError = false) {
  if (!tabId) return;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await chrome.tabs.sendMessage(tabId, { type: "SHOW_STATUS", message, isError });
      return;
    } catch (error) {
      if (attempt === 4) {
        console.warn("Could not display extension status in tab:", error);
      }
      await delay(200);
    }
  }
}

async function searchIhavecpuFromZaapi(keyword) {
  const cleanKeyword = String(keyword || "").trim();
  if (!cleanKeyword) {
    throw new Error("กรุณาระบุคำค้นหาสินค้า");
  }

  const searchUrl = `https://www.ihavecpu.com/category?keyword=${encodeURIComponent(cleanKeyword)}`;

  // 1. ค้นหาแท็บ ihavecpu ที่เปิดอยู่แล้ว
  const allTabs = await chrome.tabs.query({
    url: ["https://ihavecpu.com/*", "https://www.ihavecpu.com/*"]
  });

  let targetTab = allTabs.find((t) => t.id && !t.url?.includes("/diy/share/")) || allTabs[0];

  if (targetTab?.id) {
    await chrome.tabs.update(targetTab.id, { active: true });
    if (targetTab.windowId) {
      await chrome.windows.update(targetTab.windowId, { focused: true }).catch(() => {});
    }

    try {
      const res = await chrome.tabs.sendMessage(targetTab.id, {
        type: "FILL_AND_SEARCH_IHAVECPU",
        keyword: cleanKeyword
      });
      if (res?.ok) return { ok: true, tabId: targetTab.id };
    } catch (err) {
      console.warn("Could not message existing ihavecpu tab, navigating to search URL:", err);
    }

    await chrome.tabs.update(targetTab.id, { url: searchUrl });
    return { ok: true, tabId: targetTab.id };
  }

  // 2. ถ้ายังไม่มีแท็บ ihavecpu ให้เปิดแท็บใหม่
  const newTab = await chrome.tabs.create({
    url: "https://www.ihavecpu.com/",
    active: true
  });

  let loaded = false;
  const loadPromise = new Promise((resolve) => {
    const onUpdated = (tabId, info) => {
      if (tabId === newTab.id && info.status === "complete") {
        chrome.tabs.onUpdated.removeListener(onUpdated);
        loaded = true;
        resolve(true);
      }
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
    setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve(false);
    }, 8000);
  });

  await loadPromise;

  if (loaded && newTab.id) {
    try {
      await delay(600);
      const res = await chrome.tabs.sendMessage(newTab.id, {
        type: "FILL_AND_SEARCH_IHAVECPU",
        keyword: cleanKeyword
      });
      if (res?.ok) return { ok: true, tabId: newTab.id };
    } catch {}
  }

  if (newTab.id) {
    await chrome.tabs.update(newTab.id, { url: searchUrl });
  }
  return { ok: true, tabId: newTab.id };
}

function getDIYShareKey(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return "";
  }

  if (url.protocol !== "https:" || url.hostname.replace(/^www\./i, "").toLowerCase() !== "ihavecpu.com") {
    return "";
  }
  return url.pathname.match(/^\/diy\/share\/([^/]+)\/?$/i)?.[1] || "";
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function getReadyDIYTab(sourceTabId) {
  if (!sourceTabId) throw new Error("ไม่พบแท็บหน้า DIY ที่เริ่มการทำงาน");
  const deadline = Date.now() + 10000;
  let currentTab;
  while (Date.now() < deadline) {
    currentTab = await chrome.tabs.get(sourceTabId);
    const shareKey = getDIYShareKey(currentTab.url || "");
    if (currentTab.status === "complete" && shareKey) {
      return { tab: currentTab, shareKey };
    }
    await delay(500);
  }
  throw new Error("หน้าแชร์สเป็ค DIY ยังไม่พร้อมใช้งานภายในเวลาที่กำหนด กรุณารอให้หน้าโหลดเสร็จแล้วลองอีกครั้ง");
}

async function sendAdmetaMessage(tabId, message) {
  let lastError;
  let injectedOnce = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    const tab = await chrome.tabs.get(tabId);
    const rawUrl = tab.url || tab.pendingUrl || "";
    if (rawUrl) {
      let url;
      try {
        url = new URL(rawUrl);
      } catch {
        url = null;
      }
      if (url && url.hostname !== "admeta.me") {
        throw new Error("กรุณาเข้าสู่ระบบ AdMeta แล้วเปิดหน้า Spec Builder V2 ก่อนลองอีกครั้ง");
      }
      if (url && /\/(?:login|signin|sign-in|auth)(?:\/|$)/i.test(url.pathname)) {
        throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองอีกครั้ง");
      }
    }
    if (tab.status === "complete" && isAdmetaSpecBuilderUrl(tab.url || "")) {
      try {
        return await chrome.tabs.sendMessage(tabId, message);
      } catch (error) {
        lastError = error;
        if (!injectedOnce && chrome.scripting?.executeScript) {
          injectedOnce = true;
          try {
            await chrome.scripting.executeScript({
              target: { tabId },
              files: ["notification-banner.js", "admeta-spec-builder.js"]
            });
          } catch {}
        }
      }
    }
    await delay(500);
  }
  throw new Error(`หน้า AdMeta ยังไม่พร้อมรับคำสั่ง กรุณาตรวจสอบการเข้าสู่ระบบและลองอีกครั้ง (${lastError?.message || "หน้าเว็บยังโหลดไม่เสร็จ"})`);
}

async function sendZaapiMessage(tabId, message) {
  let lastError;
  for (let attempt = 0; attempt < 15; attempt++) {
    const tab = await chrome.tabs.get(tabId);
    if (!/^https:\/\/app\.zaapi\.com\//i.test(tab.url || "")) {
      throw new Error("แท็บ Zaapi เปลี่ยนหน้าแล้ว กรุณาเลือกห้องแชตใน Zaapi แล้วลองอีกครั้ง");
    }
    if (tab.status === "complete") {
      try {
        return await chrome.tabs.sendMessage(tabId, message);
      } catch (error) {
        lastError = error;
      }
    }
    await delay(400);
  }
  throw new Error(`หน้า Zaapi ยังไม่พร้อมรับคำสั่ง กรุณารอให้หน้าโหลดเสร็จแล้วลองอีกครั้ง (${lastError?.message || "หน้าเว็บยังโหลดไม่เสร็จ"})`);
}

async function prepareZaapiProduct(product) {
  if (typeof product.text !== "string" || !product.text.trim() || product.text.length > 10000) {
    throw new Error("ไม่พบข้อความสินค้า กรุณาเปิดหน้าสินค้าแล้วลองอีกครั้ง");
  }

  const candidateUrls = [
    ...(Array.isArray(product.imageUrls) ? product.imageUrls : []),
    ...(typeof product.imageUrl === "string" && product.imageUrl ? [product.imageUrl] : [])
  ].filter((v, idx, arr) => v && arr.indexOf(v) === idx);

  let imageDataUrl = typeof product.imageDataUrl === "string" && product.imageDataUrl.startsWith("data:image/")
    ? product.imageDataUrl
    : "";

  if (!imageDataUrl && candidateUrls.length > 0) {
    try {
      imageDataUrl = await fetchProductImage(candidateUrls);
    } catch (imgErr) {
      console.warn("Could not fetch product image from URLs, will fall back if needed:", imgErr);
      if (!product.allowTextOnlyFallback) {
        throw imgErr;
      }
    }
  }

  await chrome.storage.local.set({
    lastZaapiProduct: {
      text: product.text,
      imageUrl: candidateUrls[0] || product.imageUrl || "",
      imageUrls: candidateUrls,
      fileName: product.fileName || "ihavecpu-product.png"
    }
  });

  const zaapiTab = await verifyZaapiTab(await getZaapiTab());

  await chrome.tabs.update(zaapiTab.id, { active: true });
  if (zaapiTab.windowId) {
    await chrome.windows.update(zaapiTab.windowId, { focused: true }).catch(() => {});
  }
  try {
    await verifyZaapiTab(zaapiTab);
    if (!imageDataUrl) {
      const textOnlyResult = await sendZaapiMessage(zaapiTab.id, {
        type: "INSERT_ZAAPI_MESSAGE",
        text: product.text
      });
      if (!textOnlyResult?.ok) throw new Error(textOnlyResult?.error || "ใส่ข้อความใน Zaapi ไม่สำเร็จ");
      return { ...textOnlyResult, imageAttached: false };
    }
    const result = await sendZaapiMessage(zaapiTab.id, {
      type: "PREPARE_ZAAPI_PRODUCT",
      text: product.text,
      imageDataUrl,
      fileName: product.fileName || "ihavecpu-product.png"
    });
    if (!result?.ok) throw new Error(result?.error || "ใส่ข้อความและแนบรูปใน Zaapi ไม่สำเร็จ");
    return result;
  } catch (error) {
    await showTabStatus(zaapiTab.id, error.message || "ใส่ข้อความและแนบรูปใน Zaapi ไม่สำเร็จ", true);
    throw error;
  }
}

async function prepareZaapiText(text) {
  if (typeof text !== "string" || !text.trim() || text.length > 2000) {
    throw new Error("ไม่พบราคาและลิงก์สเป็ค DIY");
  }

  const zaapiTab = await verifyZaapiTab(await getZaapiTab());

  await chrome.tabs.update(zaapiTab.id, { active: true });
  if (zaapiTab.windowId) {
    await chrome.windows.update(zaapiTab.windowId, { focused: true }).catch(() => {});
  }
  try {
    await verifyZaapiTab(zaapiTab);
    const result = await sendZaapiMessage(zaapiTab.id, {
      type: "INSERT_ZAAPI_MESSAGE",
      text
    });
    if (!result?.ok) throw new Error(result?.error || "ใส่ราคาและลิงก์ใน Zaapi ไม่สำเร็จ");
    return result;
  } catch (error) {
    await showTabStatus(zaapiTab.id, error.message || "ใส่ข้อความสเป็ค DIY ใน Zaapi ไม่สำเร็จ", true);
    throw error;
  }
}

async function prepareAdmetaZaapi(sourceTabId) {
  const { tab: sourceTab, shareKey: sourceShareKey } = await getReadyDIYTab(sourceTabId);
  const productUrl = new URL(sourceTab.url);
  productUrl.hash = "";
  const productShareKey = getDIYShareKey(productUrl.href);
  if (!productShareKey || productShareKey !== sourceShareKey) {
    throw new Error("ไม่พบลิงก์แชร์สเป็ค DIY ในแท็บปัจจุบัน กรุณารอให้หน้าสเป็คพร้อมแล้วลองอีกครั้ง");
  }

  const selectedZaapiTab = await getZaapiTab();
  const zaapiTab = selectedZaapiTab ? await verifyZaapiTab(selectedZaapiTab) : null;
  if (!zaapiTab?.id) {
    await chrome.tabs.create({ url: "https://app.zaapi.com/", active: true });
    throw new Error("เปิดหน้า Zaapi ให้แล้ว กรุณาเข้าสู่ระบบและเปิดห้องแชต Zaapi ที่ต้องการ จากนั้นกดปุ่มคำนวณอีกครั้ง");
  }

  const admetaTabs = await chrome.tabs.query({ url: "https://admeta.me/*" });
  let readyAdmetaTab = admetaTabs
    .filter((tab) => isAdmetaSpecBuilderUrl(tab.url || ""))
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];

  if (!readyAdmetaTab?.id) {
    const loginTab = admetaTabs.find((tab) =>
      /\/(?:login|signin|sign-in|auth)(?:\/|$)/i.test(new URL(tab.url || "https://admeta.me/").pathname)
    );
    if (loginTab?.id) {
      await chrome.tabs.update(loginTab.id, { active: true });
      if (loginTab.windowId) {
        await chrome.windows.update(loginTab.windowId, { focused: true }).catch(() => {});
      }
      throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองคำนวณสเป็คอีกครั้ง");
    }
    readyAdmetaTab = await chrome.tabs.create({
      url: "https://admeta.me/admin/spec-builder-v2",
      active: true
    });
  }

  await chrome.tabs.update(readyAdmetaTab.id, { active: true });
  if (readyAdmetaTab.windowId) {
    await chrome.windows.update(readyAdmetaTab.windowId, { focused: true }).catch(() => {});
  }
  if (
    readyAdmetaTab.url &&
    /^https:\/\/admeta\.me\/admin\/spec-builder-v2\/[^/]+/i.test(readyAdmetaTab.url)
  ) {
    await navigateTabAndWait(readyAdmetaTab.id, "https://admeta.me/admin/spec-builder-v2", RELOAD_TIMEOUT_MS);
    await delay(500);
  }

  let calculated;
  try {
    calculated = await sendAdmetaMessage(readyAdmetaTab.id, {
      type: "CALCULATE_ADMETA_DIY_MESSAGE",
      diyUrl: productUrl.href
    });
  } catch (error) {
    const errMsg = /กรุณาเข้าสู่ระบบ AdMeta/.test(error.message || "")
      ? error.message
      : `ติดต่อหน้า AdMeta ไม่สำเร็จ กรุณาเข้าสู่ระบบและเปิดหน้า Spec Builder V2 แล้วลองใหม่ (${error.message})`;
    await showTabStatus(readyAdmetaTab.id, errMsg, true);
    throw new Error(errMsg);
  }

  if (!calculated?.ok || typeof calculated.text !== "string" || !calculated.text.trim()) {
    const errMsg = calculated?.error || "AdMeta ไม่ได้สร้างข้อความสำหรับส่งลูกค้า";
    await showTabStatus(readyAdmetaTab.id, errMsg, true);
    throw new Error(errMsg);
  }

  if (calculated.needsUrlReset) {
    chrome.tabs.update(readyAdmetaTab.id, { url: "https://admeta.me/admin/spec-builder-v2" }).catch(() => {});
  }

  const targetZaapiTab = await verifyZaapiTab(zaapiTab);
  await chrome.tabs.update(targetZaapiTab.id, { active: true });
  if (targetZaapiTab.windowId) {
    await chrome.windows.update(targetZaapiTab.windowId, { focused: true }).catch(() => {});
  }

  try {
    await verifyZaapiTab(targetZaapiTab);
    const inserted = await sendZaapiMessage(targetZaapiTab.id, {
      type: "INSERT_ZAAPI_MESSAGE",
      text: calculated.text
    });
    if (!inserted?.ok) throw new Error(inserted?.error || "ใส่ข้อความใน Zaapi ไม่สำเร็จ");

    return {
      ok: true,
      zaapiTabId: targetZaapiTab.id,
      specNumber: calculated.specNumber || "",
      resetError: calculated.resetError || ""
    };
  } catch (error) {
    await showTabStatus(targetZaapiTab.id, error.message || "ใส่ข้อความใน Zaapi ไม่สำเร็จ", true);
    throw error;
  }
}

async function prepareAdmetaCopyOnly(sourceTabId) {
  const { tab: sourceTab, shareKey: sourceShareKey } = await getReadyDIYTab(sourceTabId);
  const productUrl = new URL(sourceTab.url);
  productUrl.hash = "";
  const productShareKey = getDIYShareKey(productUrl.href);
  if (!productShareKey || productShareKey !== sourceShareKey) {
    throw new Error("ไม่พบลิงก์แชร์สเป็ค DIY ในแท็บปัจจุบัน กรุณารอให้หน้าสเป็คพร้อมแล้วลองอีกครั้ง");
  }

  const admetaTabs = await chrome.tabs.query({ url: "https://admeta.me/*" });
  let readyAdmetaTab = admetaTabs
    .filter((tab) => isAdmetaSpecBuilderUrl(tab.url || ""))
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];

  if (!readyAdmetaTab?.id) {
    const loginTab = admetaTabs.find((tab) =>
      /\/(?:login|signin|sign-in|auth)(?:\/|$)/i.test(new URL(tab.url || "https://admeta.me/").pathname)
    );
    if (loginTab?.id) {
      await chrome.tabs.update(loginTab.id, { active: true });
      if (loginTab.windowId) {
        await chrome.windows.update(loginTab.windowId, { focused: true }).catch(() => {});
      }
      throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองคำนวณสเป็คอีกครั้ง");
    }
    readyAdmetaTab = await chrome.tabs.create({
      url: "https://admeta.me/admin/spec-builder-v2",
      active: true
    });
  }

  await chrome.tabs.update(readyAdmetaTab.id, { active: true });
  if (readyAdmetaTab.windowId) {
    await chrome.windows.update(readyAdmetaTab.windowId, { focused: true }).catch(() => {});
  }
  if (
    readyAdmetaTab.url &&
    /^https:\/\/admeta\.me\/admin\/spec-builder-v2\/[^/]+/i.test(readyAdmetaTab.url)
  ) {
    await navigateTabAndWait(readyAdmetaTab.id, "https://admeta.me/admin/spec-builder-v2", RELOAD_TIMEOUT_MS);
    await delay(500);
  }

  let calculated;
  try {
    calculated = await sendAdmetaMessage(readyAdmetaTab.id, {
      type: "CALCULATE_ADMETA_DIY_MESSAGE",
      diyUrl: productUrl.href
    });
  } catch (error) {
    const errMsg = /กรุณาเข้าสู่ระบบ AdMeta/.test(error.message || "")
      ? error.message
      : `ติดต่อหน้า AdMeta ไม่สำเร็จ กรุณาเข้าสู่ระบบและเปิดหน้า Spec Builder V2 แล้วลองใหม่ (${error.message})`;
    await showTabStatus(readyAdmetaTab.id, errMsg, true);
    throw new Error(errMsg);
  }

  if (!calculated?.ok || typeof calculated.text !== "string" || !calculated.text.trim()) {
    const errMsg = calculated?.error || "AdMeta ไม่ได้สร้างข้อความสำหรับส่งลูกค้า";
    await showTabStatus(readyAdmetaTab.id, errMsg, true);
    throw new Error(errMsg);
  }

  if (calculated.needsUrlReset) {
    chrome.tabs.update(readyAdmetaTab.id, { url: "https://admeta.me/admin/spec-builder-v2" }).catch(() => {});
  }

  await chrome.tabs.update(sourceTab.id, { active: true }).catch(() => {});
  if (sourceTab.windowId) {
    await chrome.windows.update(sourceTab.windowId, { focused: true }).catch(() => {});
  }

  return {
    ok: true,
    text: calculated.text,
    specNumber: calculated.specNumber || "",
    resetError: calculated.resetError || ""
  };
}

async function openPromoSetForUpgrade(searchTerm) {
  if (typeof searchTerm !== "string" || !searchTerm.trim() || searchTerm.length > 160) {
    throw new Error("ไม่พบรหัสเซ็ตโปรสำหรับค้นหาใน AdMeta");
  }

  const admetaTabs = await chrome.tabs.query({ url: "https://admeta.me/*" });
  const admetaTab = admetaTabs
    .filter((tab) => isAdmetaSpecBuilderUrl(tab.url || ""))
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  let readyAdmetaTab = admetaTab;

  if (!readyAdmetaTab?.id) {
    const loginTab = admetaTabs.find((tab) =>
      /\/(?:login|signin|sign-in|auth)(?:\/|$)/i.test(new URL(tab.url || "https://admeta.me/").pathname)
    );
    if (loginTab?.id) {
      await chrome.tabs.update(loginTab.id, { active: true });
      if (loginTab.windowId) {
        await chrome.windows.update(loginTab.windowId, { focused: true }).catch(() => {});
      }
      throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองเปิดเซ็ตโปรอีกครั้ง");
    }
    readyAdmetaTab = await chrome.tabs.create({
      url: "https://admeta.me/admin/spec-builder-v2",
      active: true
    });
  }

  await chrome.tabs.update(readyAdmetaTab.id, { active: true });
  if (readyAdmetaTab.windowId) {
    await chrome.windows.update(readyAdmetaTab.windowId, { focused: true }).catch(() => {});
  }
  if (
    readyAdmetaTab.url &&
    /^https:\/\/admeta\.me\/admin\/spec-builder-v2\/[^/]+/i.test(readyAdmetaTab.url)
  ) {
    await navigateTabAndWait(readyAdmetaTab.id, "https://admeta.me/admin/spec-builder-v2", RELOAD_TIMEOUT_MS);
    await delay(500);
  }
  let result;
  try {
    result = await sendAdmetaMessage(readyAdmetaTab.id, {
      type: "OPEN_PROMO_SET_FOR_UPGRADE",
      searchTerm: searchTerm.trim()
    });
  } catch (firstErr) {
    if (/กรุณาเข้าสู่ระบบ AdMeta/.test(firstErr.message || "")) throw firstErr;
    await navigateTabAndWait(readyAdmetaTab.id, "https://admeta.me/admin/spec-builder-v2", RELOAD_TIMEOUT_MS);
    await delay(500);
    try {
      result = await sendAdmetaMessage(readyAdmetaTab.id, {
        type: "OPEN_PROMO_SET_FOR_UPGRADE",
        searchTerm: searchTerm.trim()
      });
    } catch (error) {
      if (/กรุณาเข้าสู่ระบบ AdMeta/.test(error.message || "")) throw error;
      const errorMessage = `ติดต่อหน้า AdMeta ไม่สำเร็จ กรุณาเข้าสู่ระบบและเปิดหน้า Spec Builder V2 แล้วลองอีกครั้ง (${error.message})`;
      await showTabStatus(readyAdmetaTab.id, errorMessage, true);
      throw new Error(errorMessage);
    }
  }
  if (!result?.ok) {
    const errorMessage = result?.error || "เปิดเซ็ตโปรใน AdMeta ไม่สำเร็จ";
    await showTabStatus(readyAdmetaTab.id, errorMessage, true);
    throw new Error(errorMessage);
  }

  await showTabStatus(readyAdmetaTab.id, `เปิดเซ็ตโปร ${searchTerm.trim()} ใน AdMeta แล้ว เลือกชิ้นส่วนเพื่ออัปเกรดและคำนวณราคาได้เลย`);
  return { ok: true, setName: result.setName || searchTerm.trim() };
}

async function searchSpecInAdmetaTab(searchTerm) {
  if (typeof searchTerm !== "string" || !searchTerm.trim() || searchTerm.length > 300) {
    throw new Error("กรุณาระบุคำค้นหางบหรือสเป็คสำหรับค้นหาใน AdMeta");
  }

  const admetaTabs = await chrome.tabs.query({ url: "https://admeta.me/*" });
  const admetaTab = admetaTabs
    .filter((tab) => isAdmetaSpecBuilderUrl(tab.url || ""))
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  let readyAdmetaTab = admetaTab;

  if (!readyAdmetaTab?.id) {
    const loginTab = admetaTabs.find((tab) =>
      /\/(?:login|signin|sign-in|auth)(?:\/|$)/i.test(new URL(tab.url || "https://admeta.me/").pathname)
    );
    if (loginTab?.id) {
      await chrome.tabs.update(loginTab.id, { active: true });
      if (loginTab.windowId) {
        await chrome.windows.update(loginTab.windowId, { focused: true }).catch(() => {});
      }
      throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองค้นหาสเป็คอีกครั้ง");
    }
    readyAdmetaTab = await chrome.tabs.create({
      url: "https://admeta.me/admin/spec-builder-v2",
      active: true
    });
  }

  await chrome.tabs.update(readyAdmetaTab.id, { active: true });
  if (readyAdmetaTab.windowId) {
    await chrome.windows.update(readyAdmetaTab.windowId, { focused: true }).catch(() => {});
  }
  if (
    readyAdmetaTab.url &&
    /^https:\/\/admeta\.me\/admin\/spec-builder-v2\/[^/]+/i.test(readyAdmetaTab.url)
  ) {
    await navigateTabAndWait(readyAdmetaTab.id, "https://admeta.me/admin/spec-builder-v2", RELOAD_TIMEOUT_MS);
    await delay(500);
  }

  let result;
  try {
    result = await sendAdmetaMessage(readyAdmetaTab.id, {
      type: "SEARCH_ADMETA_SPEC",
      searchTerm: searchTerm.trim()
    });
  } catch (firstErr) {
    if (/กรุณาเข้าสู่ระบบ AdMeta/.test(firstErr.message || "")) throw firstErr;
    await navigateTabAndWait(readyAdmetaTab.id, "https://admeta.me/admin/spec-builder-v2", RELOAD_TIMEOUT_MS);
    await delay(500);
    try {
      result = await sendAdmetaMessage(readyAdmetaTab.id, {
        type: "SEARCH_ADMETA_SPEC",
        searchTerm: searchTerm.trim()
      });
    } catch (error) {
      if (/กรุณาเข้าสู่ระบบ AdMeta/.test(error.message || "")) throw error;
      const errorMessage = `ติดต่อหน้า AdMeta ไม่สำเร็จ กรุณาเข้าสู่ระบบและเปิดหน้า Spec Builder V2 แล้วลองอีกครั้ง (${error.message})`;
      await showTabStatus(readyAdmetaTab.id, errorMessage, true);
      throw new Error(errorMessage);
    }
  }
  if (!result?.ok) {
    const errorMessage = result?.error || "ค้นหาสเป็คใน AdMeta ไม่สำเร็จ";
    await showTabStatus(readyAdmetaTab.id, errorMessage, true);
    throw new Error(errorMessage);
  }

  const finalTerm = result.searchTerm || searchTerm.trim();
  if (result.loadedFromHistory) {
    await showTabStatus(readyAdmetaTab.id, `ค้นหาและโหลดสเปก "${finalTerm}" จากประวัติใน AdMeta เรียบร้อยแล้ว`);
    return { ok: true, searchTerm: finalTerm, loadedFromHistory: true };
  }

  await showTabStatus(readyAdmetaTab.id, `ค้นหา "${finalTerm}" ใน AdMeta แล้ว — เลือกสเปกที่ต้องการได้เลย`);
  return { ok: true, searchTerm: finalTerm, loadedFromHistory: false };
}

async function sendPlatformCalculatorMessage(tabId, message) {
  let lastError;
  let injectedOnce = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    const tab = await chrome.tabs.get(tabId);
    const rawUrl = tab.pendingUrl || tab.url || "";
    if (rawUrl) {
      let url;
      try {
        url = new URL(rawUrl);
      } catch {
        url = null;
      }
      if (url && url.hostname !== "admeta.me") {
        throw new Error("กรุณาเข้าสู่ระบบ AdMeta แล้วเปิดหน้าคำนวณราคาแพลตฟอร์มก่อนลองอีกครั้ง");
      }
      if (url && /\/(?:login|signin|sign-in|auth)(?:\/|$)/i.test(url.pathname)) {
        throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองอีกครั้ง");
      }
    }
    if (tab.status === "complete" && isAdmetaPlatformCalcUrl(tab.url || "")) {
      try {
        return await chrome.tabs.sendMessage(tabId, message);
      } catch (error) {
        lastError = error;
        if (!injectedOnce && chrome.scripting?.executeScript) {
          injectedOnce = true;
          try {
            await chrome.scripting.executeScript({
              target: { tabId },
              files: ["notification-banner.js", "admeta-spec-builder.js"]
            });
          } catch {}
        }
      }
    }
    await delay(500);
  }
  throw new Error(`หน้าคำนวณราคาแพลตฟอร์มใน AdMeta ยังไม่พร้อมรับคำสั่ง (${lastError?.message || "หน้าเว็บยังโหลดไม่เสร็จ"})`);
}

async function openAndAddPlatformCalculatorItem({ kind, title = "", diyUrl = "", resetFirst = false }) {
  const admetaTabs = await chrome.tabs.query({ url: "https://admeta.me/*" });
  let readyCalcTab = admetaTabs
    .filter((tab) => isAdmetaPlatformCalcUrl(tab.url || ""))
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];

  if (!readyCalcTab?.id) {
    const loginTab = admetaTabs.find((tab) =>
      /\/(?:login|signin|sign-in|auth)(?:\/|$)/i.test(new URL(tab.url || "https://admeta.me/").pathname)
    );
    if (loginTab?.id) {
      await chrome.tabs.update(loginTab.id, { active: true });
      if (loginTab.windowId) {
        await chrome.windows.update(loginTab.windowId, { focused: true }).catch(() => {});
      }
      throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองคำนวณราคาแพลตฟอร์มอีกครั้ง");
    }
    readyCalcTab = await chrome.tabs.create({
      url: "https://admeta.me/admin/platform/calculator",
      active: true
    });
  } else {
    await chrome.tabs.update(readyCalcTab.id, { active: true });
    if (readyCalcTab.windowId) {
      await chrome.windows.update(readyCalcTab.windowId, { focused: true }).catch(() => {});
    }
  }

  let result;
  try {
    result = await sendPlatformCalculatorMessage(readyCalcTab.id, {
      type: "ADD_PLATFORM_CALC_ITEM",
      kind,
      title,
      diyUrl,
      resetFirst
    });
    if (result?.needsPageReload) {
      await navigateTabAndWait(readyCalcTab.id, "https://admeta.me/admin/platform/calculator", RELOAD_TIMEOUT_MS);
      await delay(400);
      result = await sendPlatformCalculatorMessage(readyCalcTab.id, {
        type: "ADD_PLATFORM_CALC_ITEM",
        kind,
        title,
        diyUrl,
        resetFirst: false
      });
    }
  } catch (error) {
    if (/กรุณาเข้าสู่ระบบ AdMeta/.test(error.message || "")) throw error;
    const errorMessage = `ติดต่อหน้าคำนวณราคาแพลตฟอร์ม AdMeta ไม่สำเร็จ (${error.message})`;
    await showTabStatus(readyCalcTab.id, errorMessage, true);
    throw new Error(errorMessage);
  }

  if (!result?.ok) {
    const errorMessage = result?.error || "เพิ่มรายการในหน้าคำนวณราคาแพลตฟอร์มไม่สำเร็จ";
    await showTabStatus(readyCalcTab.id, errorMessage, true);
    throw new Error(errorMessage);
  }

  const resetPrefix = resetFirst ? "รีเซ็ตรายการเก่าแล้ว • " : "";
  let statusText = `${resetPrefix}เพิ่มรายการสินค้าในระบบคำนวณราคาแพลตฟอร์มแล้ว`;
  if (kind === "diy") {
    statusText = `${resetPrefix}กดเพิ่มสินค้า DIY วางลิงก์และดึงข้อมูลในระบบคำนวณราคาแพลตฟอร์มแล้ว`;
  } else if (kind === "comset") {
    statusText = `${resetPrefix}กดเพิ่มคอมเซ็ตและวาง "${title}" ในช่องค้นหาแล้ว`;
  } else {
    statusText = `${resetPrefix}กดเพิ่มสินค้าปกติและวาง "${title}" ในช่องค้นหาแล้ว`;
  }
  await showTabStatus(readyCalcTab.id, statusText);
  return { ok: true, kind, tabId: readyCalcTab.id };
}

async function openPlatformCalculatorWithSpecData({ baseSpecTitle, basePrice, upgradedItems }) {
  const admetaTabs = await chrome.tabs.query({ url: "https://admeta.me/*" });
  let readyCalcTab = admetaTabs
    .filter((tab) => isAdmetaPlatformCalcUrl(tab.url || ""))
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];

  if (!readyCalcTab?.id) {
    const loginTab = admetaTabs.find((tab) =>
      /\/(?:login|signin|sign-in|auth)(?:\/|$)/i.test(new URL(tab.url || "https://admeta.me/").pathname)
    );
    if (loginTab?.id) {
      await chrome.tabs.update(loginTab.id, { active: true });
      if (loginTab.windowId) {
        await chrome.windows.update(loginTab.windowId, { focused: true }).catch(() => {});
      }
      throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองคำนวณราคาแพลตฟอร์มอีกครั้ง");
    }
    readyCalcTab = await chrome.tabs.create({
      url: "https://admeta.me/admin/platform/calculator",
      active: true
    });
  } else {
    await chrome.tabs.update(readyCalcTab.id, { active: true });
    if (readyCalcTab.windowId) {
      await chrome.windows.update(readyCalcTab.windowId, { focused: true }).catch(() => {});
    }
  }

  let result;
  try {
    result = await sendPlatformCalculatorMessage(readyCalcTab.id, {
      type: "POPULATE_PLATFORM_CALC_FROM_SPEC",
      baseSpecTitle,
      basePrice,
      upgradedItems,
      resetFirst: true
    });
  } catch (error) {
    if (/กรุณาเข้าสู่ระบบ AdMeta/.test(error.message || "")) throw error;
    const errorMessage = `ติดต่อหน้าคำนวณราคาแพลตฟอร์ม AdMeta ไม่สำเร็จ (${error.message})`;
    await showTabStatus(readyCalcTab.id, errorMessage, true);
    throw new Error(errorMessage);
  }

  if (!result?.ok) {
    const errorMessage = result?.error || "นำเข้าสเปกและรายการอัปเกรดไม่สำเร็จ";
    await showTabStatus(readyCalcTab.id, errorMessage, true);
    throw new Error(errorMessage);
  }

  const upgradeCount = upgradedItems?.length || 0;
  await showTabStatus(readyCalcTab.id, `นำเข้าสเป็คหลักและรายการอัปเกรด ${upgradeCount} รายการเรียบร้อยแล้ว`);
  return { ok: true, tabId: readyCalcTab.id };
}

async function sendSaleOrderMessage(tabId, message) {
  let lastError;
  let injectedOnce = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    const tab = await chrome.tabs.get(tabId);
    const rawUrl = tab.pendingUrl || tab.url || "";
    if (rawUrl) {
      if (rawUrl.includes("/login") || rawUrl.includes("/unauthorized")) {
        throw new Error("ยังไม่ได้เข้าสู่ระบบขายหน้าร้าน กรุณาเข้าสู่ระบบก่อน แล้วกดปุ่มลงเครื่องลูกค้าหน้าร้านอีกครั้ง");
      }
    }
    if (tab.status === "complete") {
      try {
        const response = await chrome.tabs.sendMessage(tabId, message);
        return response;
      } catch (error) {
        lastError = error;
        if (!injectedOnce && chrome.scripting?.executeScript) {
          injectedOnce = true;
          try {
            await chrome.scripting.executeScript({
              target: { tabId },
              files: ["notification-banner.js", "sale-order-autofill.js"]
            });
          } catch {}
        }
      }
    }
    await delay(500);
  }
  throw new Error(`หน้าระบบขายหน้าร้านยังไม่พร้อมรับคำสั่ง (${lastError?.message || "หน้าเว็บยังโหลดไม่เสร็จ"})`);
}

async function reloadSaleOrderTab(tabId) {
  await chrome.tabs.reload(tabId);
  for (let attempt = 0; attempt < 40; attempt++) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === "complete") return;
    await delay(500);
  }
  throw new Error("รีเฟรชหน้าสร้างคำสั่งขายไม่สำเร็จ กรุณาลองอีกครั้ง");
}

async function populateSaleOrderAfterRefresh(tabId, message) {
  await reloadSaleOrderTab(tabId);
  let result = await sendSaleOrderMessage(tabId, message);

  if (!result?.ok && /รหัสไปรษณีย์/.test(result?.error || "")) {
    await reloadSaleOrderTab(tabId);
    result = await sendSaleOrderMessage(tabId, message);
  }

  return result;
}

async function openSaleOrderWithSpecData(specData) {
  const saleOrderUrl = "http://203.154.70.194:3000/sale-order/create";
  const allTabs = await chrome.tabs.query({});
  let targetTab = allTabs.find((t) => t.url && t.url.includes("203.154.70.194:3000/sale-order/create"));

  if (!targetTab?.id) {
    targetTab = await chrome.tabs.create({
      url: saleOrderUrl,
      active: true
    });
  } else {
    await chrome.tabs.update(targetTab.id, { active: true });
    if (targetTab.windowId) {
      await chrome.windows.update(targetTab.windowId, { focused: true }).catch(() => {});
    }
  }

  const result = await populateSaleOrderAfterRefresh(targetTab.id, {
    type: "POPULATE_SALE_ORDER_FROM_SPEC",
    data: specData
  });

  return result;
}

async function openSaleOrderWithDIYData(diyData) {
  const saleOrderUrl = "http://203.154.70.194:3000/sale-order/create";
  const allTabs = await chrome.tabs.query({});
  let targetTab = allTabs.find((t) => t.url && t.url.includes("203.154.70.194:3000/sale-order/create"));

  if (!targetTab?.id) {
    targetTab = await chrome.tabs.create({
      url: saleOrderUrl,
      active: true
    });
  } else {
    await chrome.tabs.update(targetTab.id, { active: true });
    if (targetTab.windowId) {
      await chrome.windows.update(targetTab.windowId, { focused: true }).catch(() => {});
    }
  }

  const result = await populateSaleOrderAfterRefresh(targetTab.id, {
    type: "POPULATE_SALE_ORDER_FROM_DIY",
    data: diyData
  });

  return result;
}

async function getProductData(tabId) {
  let lastError;
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      const result = await chrome.tabs.sendMessage(tabId, { type: "GET_PRODUCT_DATA" });
      if (result?.text) {
        return result;
      }
      if (result?.error) {
        lastError = new Error(result.error);
      }
    } catch (error) {
      lastError = error;
    }
    await delay(300);
  }
  throw lastError || new Error("หาไม่พบชื่อสินค้า ราคา หรือรูป");
}

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab?.id) return;
  const { mode = "both" } = await chrome.storage.sync.get({ mode: "both" });
  if (mode === "button") return;

  if (command === "copy-product") {
    if (!/^https:\/\/(www\.)?ihavecpu\.com\//i.test(tab.url || "")) return;
    recordUsageAction("คีย์ลัด copy-product");
    try {
      await runWithAutoResetRetry(tab.id, async () => {
        await prepareZaapiProduct(await getProductData(tab.id));
      });
    } catch (error) {
      await showTabStatus(tab.id, error.message || "เตรียมข้อความและรูปใน Zaapi ไม่สำเร็จ", true);
    }
    return;
  }

  if (command !== "fill-zaapi-message") return;
  recordUsageAction("คีย์ลัด fill-zaapi-message");
  try {
    if (/^https:\/\/(www\.)?ihavecpu\.com\//i.test(tab.url || "")) {
      await runWithAutoResetRetry(tab.id, async () => {
        await prepareZaapiProduct(await getProductData(tab.id));
      });
      return;
    }
    if (/^https:\/\/app\.zaapi\.com\//i.test(tab.url || "")) {
      await runWithAutoResetRetry(tab.id, async () => {
        const zaapiTab = await verifyZaapiTab(tab);
        const { lastZaapiProduct } = await chrome.storage.local.get({ lastZaapiProduct: null });
        if (!lastZaapiProduct) throw new Error("ยังไม่มีสินค้าให้เตรียม กรุณาเริ่มจากหน้าสินค้าบน iHAVECPU");
        const imageDataUrl = await fetchProductImage(lastZaapiProduct.imageUrls || lastZaapiProduct.imageUrl);
        const result = await sendZaapiMessage(zaapiTab.id, {
          type: "PREPARE_ZAAPI_PRODUCT",
          text: lastZaapiProduct.text,
          imageDataUrl,
          fileName: lastZaapiProduct.fileName
        });
        if (!result?.ok) throw new Error(result?.error || "ใส่ข้อความและแนบรูปใน Zaapi ไม่สำเร็จ");
      });
      return;
    }
  } catch (error) {
    await showTabStatus(tab.id, error.message || "ใส่ข้อความใน Zaapi ไม่สำเร็จ", true);
  }
});


// ============================================================================
// ระบบตรวจสอบเวอร์ชันและรีโหลดส่วนขยายอัตโนมัติ (GitHub + Local Disk Watcher สำหรับ V4)
// ============================================================================
const UPDATE_ALARM_NAME = "ihavecpu-auto-update-check";
const ADMIN_NOTICE_ALARM_NAME = "ihavecpu-admin-update-notice";
const MACHINE_STATS_TOPIC = "ihc_ext_stat_9f4b2c8e1d7a6053";
const DEFAULT_GITHUB_OWNER = "orangnakao-tech";
const DEFAULT_GITHUB_REPO = "ihavecpu-copy-product";
let activeOperationsCount = 0;
let lastQuickDiskCheckAt = 0;

function compareVersions(v1, v2) {
  const p1 = String(v1 || "0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const p2 = String(v2 || "0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(p1.length, p2.length);
  for (let i = 0; i < len; i++) {
    const a = p1[i] || 0;
    const b = p2[i] || 0;
    if (a > b) return 1;
    if (a < b) return -1;
  }
  return 0;
}

async function getUpdateConfig() {
  try {
    const res = await fetch(chrome.runtime.getURL("update-config.json"), { cache: "no-store" });
    if (res.ok) {
      const fileConfig = await res.json();
      const { customUpdateConfig } = await chrome.storage.local.get({ customUpdateConfig: null });
      const rawOwner = customUpdateConfig?.githubOwner || fileConfig.githubOwner || DEFAULT_GITHUB_OWNER;
      return {
        githubOwner: rawOwner === "YOUR_GITHUB_USERNAME" ? DEFAULT_GITHUB_OWNER : rawOwner,
        githubRepo: customUpdateConfig?.githubRepo || fileConfig.githubRepo || DEFAULT_GITHUB_REPO,
        branch: customUpdateConfig?.branch || fileConfig.branch || "main",
        checkIntervalMinutes: Number(fileConfig.checkIntervalMinutes) || 2,
        releaseNotes: Array.isArray(fileConfig.releaseNotes) ? fileConfig.releaseNotes : []
      };
    }
  } catch (err) {
    console.warn("Could not read update-config.json:", err);
  }
  return {
    githubOwner: DEFAULT_GITHUB_OWNER,
    githubRepo: DEFAULT_GITHUB_REPO,
    branch: "main",
    checkIntervalMinutes: 2,
    releaseNotes: []
  };
}

async function fetchRemoteManifestVersion(owner, repo, branch) {
  const ts = Date.now();
  const encOwner = encodeURIComponent(owner);
  const encRepo = encodeURIComponent(repo);
  const encBranch = encodeURIComponent(branch || "main");

  // 1. เช็กผ่าน GitHub Contents API ก่อน (ไม่ติด Cache 5 นาทีของ raw.githubusercontent.com)
  const apiUrls = [
    `https://api.github.com/repos/${encOwner}/${encRepo}/contents/manifest.json?ref=${encBranch}&t=${ts}`,
    `https://api.github.com/repos/${encOwner}/${encRepo}/contents/ihavecpu-copy-product-v4/manifest.json?ref=${encBranch}&t=${ts}`
  ];
  for (const apiUrl of apiUrls) {
    try {
      const res = await fetch(apiUrl, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data?.content) {
          const decoded = new TextDecoder("utf-8").decode(
            Uint8Array.from(atob(data.content.replace(/\s+/g, "")), (c) => c.charCodeAt(0))
          ).replace(/^\uFEFF/, "").trim();
          const parsed = JSON.parse(decoded);
          if (parsed?.version) return String(parsed.version);
        }
      }
    } catch {}
  }

  // 2. Fallback เช็กจาก raw.githubusercontent.com
  const rawUrls = [
    `https://raw.githubusercontent.com/${encOwner}/${encRepo}/${encBranch}/manifest.json?t=${ts}`,
    `https://raw.githubusercontent.com/${encOwner}/${encRepo}/${encBranch}/ihavecpu-copy-product-v4/manifest.json?t=${ts}`
  ];
  for (const rawUrl of rawUrls) {
    try {
      const res = await fetch(rawUrl, { cache: "no-store" });
      if (res.ok) {
        const text = (await res.text()).replace(/^\uFEFF/, "").trim();
        const parsed = JSON.parse(text);
        if (parsed?.version) return String(parsed.version);
      }
    } catch {}
  }
  return null;
}

async function fetchRemoteUpdateConfig(owner, repo, branch) {
  const ts = Date.now();
  const encOwner = encodeURIComponent(owner);
  const encRepo = encodeURIComponent(repo);
  const encBranch = encodeURIComponent(branch || "main");

  const apiUrls = [
    `https://api.github.com/repos/${encOwner}/${encRepo}/contents/update-config.json?ref=${encBranch}&t=${ts}`,
    `https://api.github.com/repos/${encOwner}/${encRepo}/contents/ihavecpu-copy-product-v4/update-config.json?ref=${encBranch}&t=${ts}`
  ];
  for (const apiUrl of apiUrls) {
    try {
      const res = await fetch(apiUrl, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data?.content) {
          const decoded = new TextDecoder("utf-8").decode(
            Uint8Array.from(atob(data.content.replace(/\s+/g, "")), (c) => c.charCodeAt(0))
          ).replace(/^\uFEFF/, "").trim();
          const parsed = JSON.parse(decoded);
          if (parsed && Array.isArray(parsed.releaseNotes)) return parsed;
        }
      }
    } catch {}
  }

  const rawUrls = [
    `https://raw.githubusercontent.com/${encOwner}/${encRepo}/${encBranch}/update-config.json?t=${ts}`,
    `https://raw.githubusercontent.com/${encOwner}/${encRepo}/${encBranch}/ihavecpu-copy-product-v4/update-config.json?t=${ts}`
  ];
  for (const rawUrl of rawUrls) {
    try {
      const res = await fetch(rawUrl, { cache: "no-store" });
      if (res.ok) {
        const text = (await res.text()).replace(/^\uFEFF/, "").trim();
        const parsed = JSON.parse(text);
        if (parsed && Array.isArray(parsed.releaseNotes)) return parsed;
      }
    } catch {}
  }
  return null;
}

async function reinjectContentScriptsIntoOpenTabs() {
  if (!chrome.scripting?.executeScript) return;
  try {
    const ihcAndZaapiTabs = await chrome.tabs.query({
      url: ["https://ihavecpu.com/*", "https://www.ihavecpu.com/*", "https://app.zaapi.com/*"]
    });
    for (const tab of ihcAndZaapiTabs) {
      if (tab?.id) {
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["notification-banner.js", "content.js"]
        }).catch(() => {});
      }
    }
    const admetaTabs = await chrome.tabs.query({
      url: ["https://admeta.me/*"]
    });
    for (const tab of admetaTabs) {
      if (tab?.id) {
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["notification-banner.js", "admeta-spec-builder.js"]
        }).catch(() => {});
      }
    }
  } catch {}
}

async function broadcastUpdateNotice(statusObj) {
  // ผู้ใช้ต้องการให้อัปเดตอัตโนมัติเบื้องหลัง ไม่ต้องแสดงกล่องแจ้งเตือนขึ้นมาบนหน้าเว็บอีกต่อไป
  return;
}

async function quickCheckDiskUpdate() {
  const now = Date.now();
  if (now - lastQuickDiskCheckAt < 10000 || activeOperationsCount > 0 || autoReloadPromise) return;
  lastQuickDiskCheckAt = now;
  try {
    const loadedVersion = chrome.runtime.getManifest().version;
    const diskRes = await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" });
    if (diskRes.ok) {
      const diskText = (await diskRes.text()).replace(/^\uFEFF/, "").trim();
      const diskManifest = JSON.parse(diskText);
      if (diskManifest?.version && diskManifest.version !== loadedVersion) {
        await checkDiskAndRemoteUpdate({ autoReloadIfDiskUpdated: true });
      }
    }
  } catch {}
}

chrome.tabs.onActivated.addListener(() => {
  quickCheckDiskUpdate();
  pollAdminUpdateNotices().catch(() => {});
  sendMachineHeartbeat(false).catch(() => {});
});

if (chrome.windows?.onFocusChanged) {
  chrome.windows.onFocusChanged.addListener((winId) => {
    if (winId !== chrome.windows.WINDOW_ID_NONE) {
      quickCheckDiskUpdate();
      pollAdminUpdateNotices().catch(() => {});
      sendMachineHeartbeat(false).catch(() => {});
    }
  });
}

let lastProtocolUpdaterTriggerAt = 0;

function sanitizeStaffName(rawName) {
  const clean = String(rawName || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (/^(?:หน้าหลัก|การขาย|จัดสเปค|SpecBuddy|คำนวณเปลี่ยนสินค้า|ใบเสนอราคา|คำนวณราคาแพลตฟอร์ม|จัดการคำสั่งซื้อ|รายการคำสั่งซื้อ|Inventory|การจัดส่ง|การจัดการขนส่ง|คลังไฟล์แพลตฟอร์ม|จัดการพัสดุ|วันหยุด\s*และ\s*ประกาศ|จัดการสินค้า|บัญชี\s*และ\s*การเงิน|ใบแจ้งหนี้|แจ้งโอน|Onsite\s*Service|RMA|เจ้าหน้าที่แอดมิน|สำนักงานใหญ่|Admin|iHAVECPU)$/i.test(clean)) {
    return "";
  }
  return clean;
}

async function triggerProtocolUpdaterInOpenTab(force = false) {
  const now = Date.now();
  if (!force && now - lastProtocolUpdaterTriggerAt < 3 * 60 * 1000) return false;
  lastProtocolUpdaterTriggerAt = now;
  try {
    const tabs = await chrome.tabs.query({});
    const supportedTabs = tabs.filter((tab) =>
      tab.id !== undefined &&
      /^https:\/\/(?:(?:www\.)?ihavecpu\.com|app\.zaapi\.com|admeta\.me)\//i.test(tab.url || "")
    );
    for (const tab of supportedTabs) {
      try {
        const res = await chrome.tabs.sendMessage(tab.id, { type: "TRIGGER_PROTOCOL_UPDATER" });
        if (res?.ok) return true;
      } catch {}
    }
  } catch {}
  return false;
}

async function checkDiskAndRemoteUpdate({ autoReloadIfDiskUpdated = true } = {}) {
  const loadedVersion = chrome.runtime.getManifest().version;
  let diskVersion = loadedVersion;
  let remoteVersion = null;
  let diskNeedsReload = false;
  let remoteHasNewer = false;

  // 1. ตรวจสอบไฟล์ manifest.json ในโฟลเดอร์เครื่องแอดมิน (กรณีสคริปต์ Windows ดึงไฟล์ใหม่ลงเครื่องแล้ว)
  try {
    const diskRes = await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" });
    if (diskRes.ok) {
      const diskText = (await diskRes.text()).replace(/^\uFEFF/, "").trim();
      const diskManifest = JSON.parse(diskText);
      if (diskManifest?.version) {
        diskVersion = diskManifest.version;
        if (diskVersion !== loadedVersion) {
          diskNeedsReload = true;
        }
      }
    }
  } catch (err) {
    console.warn("Disk manifest check error:", err);
  }

  if (diskNeedsReload && autoReloadIfDiskUpdated && activeOperationsCount === 0 && !autoReloadPromise) {
    await chrome.storage.local.set({
      lastAutoUpdateReload: {
        fromVersion: loadedVersion,
        toVersion: diskVersion,
        timestamp: Date.now()
      }
    });
    await sendMachineHeartbeat(true, diskVersion);
    await delay(120);
    chrome.runtime.reload();
    return { loadedVersion, diskVersion, remoteVersion, diskNeedsReload: true, reloaded: true };
  }

  // 2. ตรวจสอบเวอร์ชันล่าสุดบน GitHub
  const config = await getUpdateConfig();
  let finalReleaseNotes = config.releaseNotes || [];
  if (config.githubOwner && config.githubOwner !== "YOUR_GITHUB_USERNAME" && config.githubRepo) {
    try {
      remoteVersion = await fetchRemoteManifestVersion(config.githubOwner, config.githubRepo, config.branch);
      if (remoteVersion && compareVersions(remoteVersion, loadedVersion) > 0) {
        remoteHasNewer = true;
        const remoteCfg = await fetchRemoteUpdateConfig(config.githubOwner, config.githubRepo, config.branch);
        if (remoteCfg && Array.isArray(remoteCfg.releaseNotes) && remoteCfg.releaseNotes.length > 0) {
          finalReleaseNotes = remoteCfg.releaseNotes;
        }
      }
    } catch (err) {
      console.warn("Remote GitHub version check failed:", err);
    }
  }

  if (remoteHasNewer && !diskNeedsReload) {
    triggerProtocolUpdaterInOpenTab().catch(() => {});
  }

  await chrome.action.setBadgeText({ text: "" }).catch(() => {});

  const statusObj = {
    loadedVersion,
    diskVersion,
    remoteVersion,
    diskNeedsReload,
    remoteHasNewer,
    checkedAt: Date.now(),
    githubOwner: config.githubOwner,
    githubRepo: config.githubRepo,
    branch: config.branch,
    silentUpdate: Boolean(config.silentUpdate),
    releaseNotes: finalReleaseNotes
  };
  await chrome.storage.local.set({ updateStatus: statusObj });
  await broadcastUpdateNotice(statusObj);
  return statusObj;
}

async function setupUpdateAlarm() {
  const config = await getUpdateConfig();
  const period = Math.max(1, Number(config.checkIntervalMinutes) || 1);
  await chrome.alarms.create(UPDATE_ALARM_NAME, { periodInMinutes: period });
}

chrome.runtime.onInstalled.addListener(() => {
  setupUpdateAlarm();
  setupAdminNoticeAlarm().catch((error) =>
    console.warn("Could not start admin update notifications:", error)
  );
  reinjectContentScriptsIntoOpenTabs();
  checkDiskAndRemoteUpdate({ autoReloadIfDiskUpdated: false });
  setTimeout(() => sendMachineHeartbeat(true), 1500);
});

chrome.runtime.onStartup.addListener(() => {
  setupUpdateAlarm();
  setupAdminNoticeAlarm().catch((error) =>
    console.warn("Could not start admin update notifications:", error)
  );
  checkDiskAndRemoteUpdate({ autoReloadIfDiskUpdated: true });
  setTimeout(() => sendMachineHeartbeat(true), 1500);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === UPDATE_ALARM_NAME) {
    checkDiskAndRemoteUpdate({ autoReloadIfDiskUpdated: true });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "OPEN_CHROME_EXTENSIONS_PAGE") {
    chrome.tabs.create({ url: "chrome://extensions/", active: true })
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === "CHECK_EXTENSION_UPDATE") {
    checkDiskAndRemoteUpdate({ autoReloadIfDiskUpdated: Boolean(message.autoReload) })
      .then((status) => sendResponse({ ok: true, status }))
      .catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === "RELOAD_EXTENSION_NOW") {
    (async () => {
      const loadedVersion = chrome.runtime.getManifest().version;
      let latestDiskVer = loadedVersion;
      for (let i = 0; i < 12; i++) {
        try {
          const diskRes = await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" });
          if (diskRes.ok) {
            const diskText = (await diskRes.text()).replace(/^\uFEFF/, "").trim();
            const diskManifest = JSON.parse(diskText);
            if (diskManifest?.version) {
              latestDiskVer = diskManifest.version;
              if (diskManifest.version !== loadedVersion) {
                break;
              }
            }
          }
        } catch {}
        if (!message.waitForDiskSync) break;
        await delay(500);
      }
      await sendMachineHeartbeat(true, latestDiskVer);
      sendResponse({ ok: true });
      setTimeout(() => chrome.runtime.reload(), 80);
    })();
    return true;
  }
  if (message?.type === "SYNC_STAFF_INFO") {
    (async () => {
      try {
        const cleanStaff = sanitizeStaffName(message.staff);
        const cleanBranch = String(message.branch || "").trim();
        if (cleanStaff) {
          const { cachedStaffName = "", cachedStaffBranch = "" } = await chrome.storage.local.get({
            cachedStaffName: "",
            cachedStaffBranch: ""
          });
          const isChanged = cleanStaff !== cachedStaffName || (cleanBranch && cleanBranch !== cachedStaffBranch);
          await chrome.storage.local.set({
            cachedStaffName: cleanStaff,
            cachedStaffBranch: cleanBranch || cachedStaffBranch
          });
          await chrome.storage.sync.set({
            syncStaffName: cleanStaff,
            syncStaffBranch: cleanBranch || cachedStaffBranch
          }).catch(() => {});
          await sendMachineHeartbeat(isChanged);
        }
      } catch {}
    })();
    return false;
  }
  if (message?.type === "FETCH_MACHINES_REGISTRY") {
    (async () => {
      try {
        const res = await fetch(`https://ntfy.sh/${MACHINE_STATS_TOPIC}/json?poll=1&since=all`, { cache: "no-store" });
        const text = await res.text();
        const lines = text.trim().split("\n");
        const { knownMachines = {} } = await chrome.storage.local.get({ knownMachines: {} });
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const rawEvent = JSON.parse(line);
            if (rawEvent.event === "message" && rawEvent.message) {
              const data = JSON.parse(rawEvent.message);
              if (data && data.id) {
                const prev = knownMachines[data.id] || {};
                const cleanIncomingStaff = sanitizeStaffName(data.staff);
                const cleanPrevStaff = sanitizeStaffName(prev.staff);
                const merged = { ...prev, ...data, staff: cleanIncomingStaff || cleanPrevStaff };
                if (!data.branch && prev?.branch) merged.branch = prev.branch;
                if (!data.pc && prev?.pc) merged.pc = prev.pc;
                if (!data.user && prev?.user) merged.user = prev.user;
                if (prev.ver && data.ver && compareVersions(prev.ver, data.ver) > 0) merged.ver = prev.ver;
                merged.ts = Math.max(Number(prev.ts) || 0, Number(data.ts) || 0);
                merged.totalClicks = Math.max(Number(prev.totalClicks) || 0, Number(data.totalClicks) || 0);
                if (data.todayClicks === undefined && prev?.todayClicks !== undefined) merged.todayClicks = prev.todayClicks;
                if (!data.lastAction && prev?.lastAction) merged.lastAction = prev.lastAction;
                if (!data.lastActionTs && prev?.lastActionTs) merged.lastActionTs = prev.lastActionTs;
                knownMachines[data.id] = merged;
              }
            }
          } catch {}
        }
        await chrome.storage.local.set({ knownMachines });
        const list = Object.values(knownMachines).sort((a, b) => (b.ts || 0) - (a.ts || 0));
        sendResponse({ ok: true, machines: list });
      } catch (err) {
        sendResponse({ ok: false, error: err.message });
      }
    })();
    return true;
  }
  if (message?.type === "KEEP_ALIVE_HEARTBEAT") {
    sendMachineHeartbeat(false).catch(() => {});
    sendResponse({ ok: true });
    return true;
  }
  if (message?.type === "CHECK_TARGET_AND_DISPLAY_NOTICE") {
    (async () => {
      try {
        const isTarget = await isNoticeTargetingThisMachine(message.notice);
        if (isTarget) {
          const isForce = Boolean(message?.notice?.forceUpdate);
          const isSilent = Boolean(message?.notice?.silent || message?.notice?.forceUpdate);
          checkDiskAndRemoteUpdate({ autoReloadIfDiskUpdated: true }).catch(() => {});
          triggerProtocolUpdaterInOpenTab(isForce).catch(() => {});
          sendMachineHeartbeat(true).catch(() => {});
          sendResponse({
            shouldShow: !isSilent && Boolean(message?.notice?.message?.trim()),
            message: String(message?.notice?.message || "").trim()
          });
        } else {
          sendResponse({ shouldShow: false });
        }
      } catch (err) {
        sendResponse({ shouldShow: false, error: err.message });
      }
    })();
    return true;
  }
});

async function isNoticeTargetingThisMachine(notice) {
  if (!notice || (notice.type !== "admin-update-notice" && notice.type !== "admin-force-update")) return false;
  if (notice.targetMachineId === "*") return true;
  if (typeof notice.targetMachineId !== "string" || !notice.targetMachineId) return false;

  let machineId = "";
  try {
    const deviceInfoResponse = await fetch(chrome.runtime.getURL("device-info.json"), { cache: "no-store" });
    if (deviceInfoResponse.ok) {
      const deviceInfo = await deviceInfoResponse.json();
      machineId = deviceInfo?.machineId || "";
    }
  } catch {}

  const { machineUid = "", cachedStaffName = "" } = await chrome.storage.local.get({
    machineUid: "",
    cachedStaffName: ""
  });
  const myIds = new Set([machineId, machineUid].filter(Boolean));
  const targetIds = new Set([
    notice.targetMachineId,
    ...(Array.isArray(notice.targetMachineIds) ? notice.targetMachineIds : [])
  ].filter(Boolean));

  for (const id of myIds) {
    if (targetIds.has(id)) return true;
  }
  if (notice.targetStaff && cachedStaffName) {
    if (sanitizeStaffName(notice.targetStaff) === sanitizeStaffName(cachedStaffName)) {
      return true;
    }
  }
  return false;
}

async function initializeAdminNoticeCursor() {
  const { adminNoticeCursor } = await chrome.storage.local.get({ adminNoticeCursor: "" });
  if (adminNoticeCursor) return;

  const response = await fetch(
    `https://ntfy.sh/${MACHINE_STATS_TOPIC}/json?poll=1&since=latest`,
    { cache: "no-store" }
  );
  if (!response.ok) throw new Error(`ntfy returned HTTP ${response.status}`);
  const lines = (await response.text()).trim().split("\n");
  let latestId = "";
  for (const line of lines) {
    if (!line.trim()) continue;
    const event = JSON.parse(line);
    if (event.id) latestId = event.id;
  }
  if (latestId) await chrome.storage.local.set({ adminNoticeCursor: latestId });
}

async function showAdminNoticeOnOpenPages(message) {
  const tabs = await chrome.tabs.query({});
  const supportedTabs = tabs.filter((tab) =>
    tab.id !== undefined &&
    /^https:\/\/(?:(?:www\.)?ihavecpu\.com|app\.zaapi\.com|admeta\.me)\//i.test(tab.url || "")
  );
  const results = await Promise.all(supportedTabs.map(async (tab) => {
    try {
      await chrome.tabs.sendMessage(tab.id, {
        type: "DISPLAY_ADMIN_UPDATE_NOTICE",
        message
      });
      return true;
    } catch {
      try {
        if (chrome.scripting?.executeScript) {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            files: ["notification-banner.js"]
          });
          await chrome.tabs.sendMessage(tab.id, {
            type: "DISPLAY_ADMIN_UPDATE_NOTICE",
            message
          });
          return true;
        }
      } catch (error) {
        console.warn(`Could not display admin notice in tab ${tab.id}:`, error.message);
      }
      return false;
    }
  }));
  return results.filter(Boolean).length;
}

async function pollAdminUpdateNotices() {
  const { adminNoticeCursor = "", adminNoticeSeenIds = [] } = await chrome.storage.local.get({
    adminNoticeCursor: "",
    adminNoticeSeenIds: []
  });
  const seenSet = new Set(Array.isArray(adminNoticeSeenIds) ? adminNoticeSeenIds : []);
  const since = adminNoticeCursor || "10m";
  const pollUrls = [
    `https://ntfy.envs.net/${MACHINE_STATS_TOPIC}/json?poll=1&since=10m`,
    `https://ntfy.sh/${MACHINE_STATS_TOPIC}/json?poll=1&since=${encodeURIComponent(since)}`
  ];

  let lines = [];
  for (const url of pollUrls) {
    try {
      const controller = new AbortController();
      const tid = setTimeout(() => controller.abort(), 3500);
      const response = await fetch(url, { cache: "no-store", signal: controller.signal });
      clearTimeout(tid);
      if (response.ok) {
        const text = (await response.text()).trim();
        if (text) {
          lines.push(...text.split("\n"));
          break; // envs.net succeeded fast; avoid waiting on degraded fallback
        }
      }
    } catch {}
  }
  if (lines.length === 0) return;

  let cursor = adminNoticeCursor;
  let machineId;
  for (const line of lines) {
    if (!line.trim()) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch (error) {
      continue;
    }
    if (event.id) cursor = event.id;
    if (event.event !== "message" || typeof event.message !== "string") continue;

    let notice;
    try {
      notice = JSON.parse(event.message);
    } catch {
      continue;
    }
    const isNotice = notice?.type === "admin-update-notice";
    const isForceUpdate = notice?.type === "admin-force-update" || Boolean(notice?.forceUpdate);
    if (!isNotice && !isForceUpdate) {
      continue;
    }
    if (isNotice && (!notice.message || typeof notice.message !== "string" || notice.message.length > 240)) {
      continue;
    }

    const noticeMsg = typeof notice.message === "string" ? notice.message.trim() : "";
    const dedupKey = `${notice.sentAt || event.time || event.id}_${notice.targetMachineId}_${notice.type}_${noticeMsg}`;
    if (seenSet.has(dedupKey)) continue;
    seenSet.add(dedupKey);

    const isTarget = await isNoticeTargetingThisMachine(notice);
    if (!isTarget) continue;

    // Trigger background update check & protocol updater immediately when notified by admin
    const isForce = Boolean(notice?.forceUpdate);
    const isSilent = Boolean(notice?.silent || notice?.forceUpdate);
    checkDiskAndRemoteUpdate({ autoReloadIfDiskUpdated: true }).catch(() => {});
    triggerProtocolUpdaterInOpenTab(isForce).catch(() => {});
    sendMachineHeartbeat(true).catch(() => {});

    if (!isSilent && notice.message && typeof notice.message === "string" && notice.message.trim()) {
      const displayedCount = await showAdminNoticeOnOpenPages(notice.message.trim());
      if (!displayedCount) {
        try {
          await chrome.notifications.create(`ihc-admin-update-${event.id}`, {
            type: "basic",
            iconUrl: chrome.runtime.getURL("notification.svg"),
            title: "แจ้งเตือนอัปเดต iHAVECPU",
            message: notice.message.trim(),
            priority: 2
          });
        } catch (error) {
          console.warn("Could not show the system update notification:", error);
        }
      }
    }
  }
  const recentSeen = Array.from(seenSet).slice(-50);
  await chrome.storage.local.set({
    adminNoticeCursor: cursor || adminNoticeCursor,
    adminNoticeSeenIds: recentSeen
  });
}

function urlFromNtfySh(event) {
  return Boolean(event && typeof event.id === "string" && event.id.length > 0);
}

async function setupAdminNoticeAlarm() {
  await chrome.alarms.create(ADMIN_NOTICE_ALARM_NAME, {
    delayInMinutes: 0.2,
    periodInMinutes: 1
  });
  await initializeAdminNoticeCursor();
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ADMIN_NOTICE_ALARM_NAME) {
    pollAdminUpdateNotices().catch((error) =>
      console.warn("Could not check admin update notifications:", error)
    );
  }
});

let lastHeartbeatSentAt = 0;
let heartbeatDebounceTimer = null;

function debounceSendHeartbeat(delayMs = 3500) {
  if (heartbeatDebounceTimer) clearTimeout(heartbeatDebounceTimer);
  heartbeatDebounceTimer = setTimeout(() => {
    sendMachineHeartbeat(true);
  }, delayMs);
}

async function recordUsageAction(actionName, details = "") {
  try {
    const todayStr = new Date().toISOString().slice(0, 10);
    const {
      totalClicks = 0,
      todayClicks = 0,
      todayDate = todayStr,
      actionsBreakdown = {}
    } = await chrome.storage.local.get({
      totalClicks: 0,
      todayClicks: 0,
      todayDate: todayStr,
      actionsBreakdown: {}
    });

    const isSameDay = todayDate === todayStr;
    const newTotal = totalClicks + 1;
    const newToday = (isSameDay ? todayClicks : 0) + 1;
    const newActions = { ...actionsBreakdown };
    newActions[actionName] = (newActions[actionName] || 0) + 1;

    await chrome.storage.local.set({
      totalClicks: newTotal,
      todayClicks: newToday,
      todayDate: todayStr,
      lastAction: actionName,
      lastActionTs: Date.now(),
      actionsBreakdown: newActions
    });
    await chrome.storage.sync.set({
      syncTotalClicks: newTotal,
      syncActionsBreakdown: newActions
    }).catch(() => {});

    debounceSendHeartbeat(3000);
  } catch (err) {
    console.warn("recordUsageAction error:", err);
  }
}

async function sendMachineHeartbeat(force = false, overrideVersion = "") {
  const now = Date.now();
  const minInterval = 35 * 1000;
  if (!force && now - lastHeartbeatSentAt < minInterval) return;
  lastHeartbeatSentAt = now;
  try {
    let deviceInfo = null;
    try {
      const devRes = await fetch(chrome.runtime.getURL("device-info.json"), { cache: "no-store" });
      if (devRes.ok) deviceInfo = await devRes.json();
    } catch {}

    const localData = await chrome.storage.local.get({
      machineUid: "",
      cachedStaffName: "",
      cachedStaffBranch: "",
      totalClicks: 0,
      todayClicks: 0,
      todayDate: "",
      lastAction: "",
      lastActionTs: 0,
      actionsBreakdown: {}
    });

    let syncData = {
      syncMachineUid: "",
      syncStaffName: "",
      syncStaffBranch: "",
      syncTotalClicks: 0,
      syncActionsBreakdown: {}
    };
    try {
      syncData = await chrome.storage.sync.get(syncData);
    } catch {}

    const staffName = sanitizeStaffName(localData.cachedStaffName) || sanitizeStaffName(syncData.syncStaffName);
    const branchName = (localData.cachedStaffBranch || syncData.syncStaffBranch || "").trim();
    const mergedTotalClicks = Math.max(Number(localData.totalClicks) || 0, Number(syncData.syncTotalClicks) || 0);
    const mergedActions = { ...(syncData.syncActionsBreakdown || {}), ...(localData.actionsBreakdown || {}) };

    const todayStr = new Date().toISOString().slice(0, 10);
    const currentTodayClicks = localData.todayDate === todayStr ? (Number(localData.todayClicks) || 0) : 0;

    const previousUid = localData.machineUid || syncData.syncMachineUid || "";
    let finalId = deviceInfo?.machineId || previousUid;
    if (!finalId) {
      finalId = "PC_" + Math.random().toString(36).substring(2, 10).toUpperCase();
    }

    // Persist restored data back to local & sync storage (supports reinstall / ลบลงใหม่)
    await chrome.storage.local.set({
      machineUid: finalId,
      cachedStaffName: staffName,
      cachedStaffBranch: branchName,
      totalClicks: mergedTotalClicks,
      actionsBreakdown: mergedActions
    }).catch(() => {});
    await chrome.storage.sync.set({
      syncMachineUid: finalId,
      syncStaffName: staffName,
      syncStaffBranch: branchName,
      syncTotalClicks: mergedTotalClicks,
      syncActionsBreakdown: mergedActions
    }).catch(() => {});

    const payload = {
      id: finalId,
      legacyId: (deviceInfo?.machineId && previousUid && previousUid !== deviceInfo.machineId) ? previousUid : "",
      pc: deviceInfo?.computerName || "",
      user: deviceInfo?.windowsUser || "",
      staff: staffName,
      branch: branchName,
      ver: overrideVersion || chrome.runtime.getManifest().version,
      ts: now,
      totalClicks: mergedTotalClicks,
      todayClicks: currentTodayClicks,
      lastAction: localData.lastAction || "เปิดส่วนขยายพร้อมใช้งาน",
      lastActionTs: localData.lastActionTs || now,
      actions: mergedActions
    };

    const bodyStr = JSON.stringify(payload);
    let sentOk = false;
    // 1. Primary high-speed delivery to ntfy.envs.net
    try {
      const res = await fetch(`https://ntfy.envs.net/${MACHINE_STATS_TOPIC}`, {
        method: "POST",
        body: bodyStr,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
        keepalive: true
      });
      if (res.ok) sentOk = true;
    } catch {}

    // 2. Fallback to ntfy.sh (with fast 3s timeout to avoid service worker hangs)
    if (!sentOk) {
      try {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 3000);
        await fetch(`https://ntfy.sh/${MACHINE_STATS_TOPIC}`, {
          method: "POST",
          body: bodyStr,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
          keepalive: true,
          signal: controller.signal
        });
        clearTimeout(tid);
      } catch {}
    }
  } catch {}
}

const HEARTBEAT_ALARM_NAME = "ihavecpu-stat-heartbeat";
chrome.alarms.create(HEARTBEAT_ALARM_NAME, { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === HEARTBEAT_ALARM_NAME) {
    sendMachineHeartbeat(false);
  }
});

setTimeout(() => sendMachineHeartbeat(true), 3500);
