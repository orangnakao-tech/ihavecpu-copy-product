/**
 * sale-order-autofill.js
 * ระบบกรอกข้อมูลสเปกลงเครื่องลูกค้าหน้าร้านอัตโนมัติ
 * ทำงานบน http://203.154.70.194:3000/sale-order/create
 */

(() => {
  const SCRIPT_ID = "__ihavecpuSaleOrderAutofillInstalled";
  if (window[SCRIPT_ID]) return;
  window[SCRIPT_ID] = true;

  console.log("[iHAVECPU] sale-order-autofill loaded on", location.href);

  let activeAutomationRun = null;
  const STOPPED_ERROR = "หยุดการทำงานตามคำสั่งแล้ว";

  // Helper: Sleep
  const sleep = (ms) => new Promise((resolve, reject) => {
    const deadline = Date.now() + ms;
    const wait = () => {
      if (activeAutomationRun?.stopRequested) {
        reject(new Error(STOPPED_ERROR));
        return;
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        resolve();
        return;
      }
      setTimeout(wait, Math.min(100, remaining));
    };
    wait();
  });

  // Helper: Toast / Status Banner
  function showStatus(message, isError = false, durationMs = 5000) {
    if (window.iHaveCpuNotificationBanner?.show) {
      window.iHaveCpuNotificationBanner.show(message, isError ? "error" : "success");
      return;
    }
    let toast = document.getElementById("ihc-sale-order-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "ihc-sale-order-toast";
      document.body.appendChild(toast);
    }
    Object.assign(toast.style, {
      position: "fixed",
      top: "20px",
      right: "20px",
      zIndex: "9999999",
      padding: "12px 20px",
      borderRadius: "8px",
      color: "#ffffff",
      background: isError ? "linear-gradient(135deg, #dc2626 0%, #991b1b 100%)" : "linear-gradient(135deg, #16a34a 0%, #15803d 100%)",
      font: "700 14px 'Noto Sans Thai', Arial, sans-serif",
      boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
      maxWidth: "420px",
      lineHeight: "1.5",
      transition: "all 0.2s ease"
    });
    toast.textContent = message;
    clearTimeout(toast.__timer);
    toast.__timer = setTimeout(() => {
      toast.remove();
    }, durationMs);
  }

  function formatMissingProducts(products) {
    return products.map((name) => `ไม่เจอสินค้า (${name})`);
  }

  function markProductNotFound(input, isNotFound) {
    if (!input) return;
    const outlinedInput = input.closest(".MuiOutlinedInput-root") || input.parentElement;
    if (outlinedInput) outlinedInput.classList.toggle("ihc-product-not-found", isNotFound);
    if (isNotFound) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");

    if (!document.getElementById("ihc-product-not-found-style")) {
      const style = document.createElement("style");
      style.id = "ihc-product-not-found-style";
      style.textContent = `
        .ihc-product-not-found .MuiOutlinedInput-notchedOutline {
          border: 2px solid #dc2626 !important;
        }
        .ihc-product-not-found input {
          color: #991b1b !important;
        }
      `;
      document.head.appendChild(style);
    }
  }

  function showMissingProducts(products) {
    let alert = document.getElementById("ihc-missing-products-alert");
    if (!alert) {
      alert = document.createElement("div");
      alert.id = "ihc-missing-products-alert";
      Object.assign(alert.style, {
        position: "fixed",
        top: "68px",
        right: "20px",
        zIndex: "10000001",
        padding: "14px 18px",
        border: "2px solid #b91c1c",
        borderRadius: "8px",
        color: "#7f1d1d",
        background: "#fef2f2",
        font: "700 14px 'Noto Sans Thai', Arial, sans-serif",
        boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
        maxWidth: "min(520px, calc(100vw - 40px))",
        maxHeight: "40vh",
        overflowY: "auto",
        lineHeight: "1.6"
      });
      alert.addEventListener("click", (event) => {
        if (event.target.closest("#ihc-close-missing-products")) {
          clearTimeout(alert.__dismissTimer);
          alert.remove();
        }
      });
      document.body.appendChild(alert);
    }
    alert.replaceChildren();

    const header = document.createElement("div");
    Object.assign(header.style, {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: "16px"
    });
    const heading = document.createElement("div");
    heading.textContent = "ไม่เจอสินค้า — กรุณาตรวจสอบช่องที่วงสีแดง";
    header.appendChild(heading);
    const closeButton = document.createElement("button");
    closeButton.id = "ihc-close-missing-products";
    closeButton.type = "button";
    closeButton.setAttribute("aria-label", "ปิดข้อความแจ้งเตือน");
    closeButton.textContent = "×";
    Object.assign(closeButton.style, {
      flex: "0 0 auto",
      border: "0",
      borderRadius: "4px",
      padding: "0 7px",
      color: "#7f1d1d",
      background: "transparent",
      font: "700 22px Arial, sans-serif",
      lineHeight: "1",
      cursor: "pointer"
    });
    header.appendChild(closeButton);
    alert.appendChild(header);
    const list = document.createElement("ul");
    list.style.margin = "8px 0 0";
    list.style.paddingLeft = "22px";
    for (const product of products) {
      const item = document.createElement("li");
      item.textContent = `ไม่เจอสินค้า (${product})`;
      list.appendChild(item);
    }
    alert.appendChild(list);
    clearTimeout(alert.__dismissTimer);
    alert.__dismissTimer = setTimeout(() => alert.remove(), 3000);
  }

  function clearMissingProductIndicators() {
    document.querySelectorAll(".ihc-product-not-found").forEach((element) => {
      element.classList.remove("ihc-product-not-found");
      element.querySelectorAll('input[aria-invalid="true"]').forEach((input) => {
        input.removeAttribute("aria-invalid");
      });
    });
    document.getElementById("ihc-missing-products-alert")?.remove();
  }

  function showStopButton() {
    const button = document.createElement("button");
    button.id = "ihc-stop-autofill";
    button.type = "button";
    button.textContent = "หยุดการทำงาน";
    Object.assign(button.style, {
      position: "fixed",
      top: "20px",
      left: "50%",
      transform: "translateX(-50%)",
      zIndex: "10000000",
      padding: "10px 18px",
      border: "0",
      borderRadius: "8px",
      background: "#b91c1c",
      color: "#fff",
      font: "700 14px 'Noto Sans Thai', Arial, sans-serif",
      boxShadow: "0 4px 14px rgba(0,0,0,0.3)",
      cursor: "pointer"
    });
    button.addEventListener("click", () => {
      if (!activeAutomationRun) return;
      activeAutomationRun.stopRequested = true;
      button.disabled = true;
      button.textContent = "กำลังหยุด...";
      showStatus("กำลังหยุดการกรอกข้อมูล กรุณารอสักครู่", false, 5000);
    });
    document.body.appendChild(button);
    return button;
  }

  async function runWithStopButton(task) {
    if (activeAutomationRun) throw new Error("กำลังกรอกข้อมูลอยู่ กรุณารอหรือกดหยุดการทำงานก่อน");
    clearMissingProductIndicators();
    const run = { stopRequested: false };
    activeAutomationRun = run;
    const stopButton = showStopButton();
    try {
      await task();
      if (run.stopRequested) throw new Error(STOPPED_ERROR);
    } finally {
      stopButton.remove();
      if (activeAutomationRun === run) activeAutomationRun = null;
    }
  }

  // Check login state
  function checkLoginState() {
    const path = location.pathname.toLowerCase();
    if (path.includes("login") || path.includes("unauthorized")) {
      return { isLoggedIn: false, reason: "อยู่หน้าล็อกอินหรือไม่มีสิทธิ์เข้าถึง" };
    }
    const bodyText = document.body?.innerText || "";
    if (bodyText.includes("เข้าสู่ระบบ") && !document.getElementById("proset") && !document.querySelector('input[name="contact"]')) {
      return { isLoggedIn: false, reason: "ตรวจพบลักษณะหน้าเข้าสู่ระบบ" };
    }
    return { isLoggedIn: true };
  }

  // Set input value cleanly for React/Formik
  function setNativeInputValue(input, val) {
    if (!input) return;
    const strVal = String(val ?? "");
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set ||
      function (v) { this.value = v; };
    setter.call(input, strVal);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  function setNativeTextareaValue(textarea, val) {
    if (!textarea) return;
    const strVal = String(val ?? "");
    textarea.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set ||
      function (value) { this.value = value; };
    setter.call(textarea, strVal);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
    textarea.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  // Type into MUI Autocomplete input to trigger query & dropdown
  async function typeInMUIAutocomplete(input, text) {
    if (!input) return;
    const strText = String(text ?? "");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set ||
      function (v) { this.value = v; };
    input.focus();
    input.select?.();
    document.execCommand("selectAll", false, null);
    document.execCommand("delete", false, null);
    if (input.value !== "") {
      setter.call(input, "");
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await sleep(50);
    if (strText) {
      document.execCommand("insertText", false, strText);
      if (input.value !== strText) {
        setter.call(input, strText);
      }
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await sleep(200);
  }

  async function closeAutocompleteDropdown(input) {
    if (!input) return;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape", code: "Escape", bubbles: true }));
    await sleep(80);
  }

  async function waitForFormReady(selector, timeoutMs = 8000) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const el = document.querySelector(selector);
      if (el) return el;
      await sleep(150);
    }
    return null;
  }

  // Find visible open listbox options (preferring the listbox bound to `input` via aria-controls)
  function getOpenAutocompleteOptions(input = null) {
    const isVisibleListbox = (lb) => {
      if (!lb) return false;
      const rect = lb.getBoundingClientRect();
      return rect.height > 10 && rect.width > 50;
    };

    let targetListbox = null;
    const controlsId = input?.getAttribute?.("aria-controls") || "";
    if (controlsId) {
      const controlled = document.getElementById(controlsId);
      if (isVisibleListbox(controlled)) {
        targetListbox = controlled;
      }
    }
    if (!targetListbox) {
      const listboxes = [...document.querySelectorAll('.MuiAutocomplete-listbox, [role="listbox"]')];
      targetListbox = listboxes.find(isVisibleListbox) || null;
    }
    if (!targetListbox) return [];
    return [...targetListbox.querySelectorAll('li, [role="option"]')].filter((opt) => {
      if (opt.getAttribute("aria-disabled") === "true") return false;
      const text = (opt.innerText || opt.textContent || "").replace(/\s+/g, " ").trim();
      if (!text) return false;
      if (/^(?:no options|ไม่พบข้อมูล|ไม่พบรายการ|loading\.{0,3}|กำลังโหลด\.{0,3})$/i.test(text)) return false;
      return true;
    });
  }

  function getMatchingAutocompleteOptions(options, query) {
    const normalizedQuery = String(query || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!normalizedQuery) return [];
    return options.filter((option) => {
      const text = (option.innerText || option.textContent || "").toLowerCase().replace(/\s+/g, " ").trim();
      return text.includes(normalizedQuery);
    });
  }

  // Wait for MUI Autocomplete options
  async function waitForAutocompleteOptions(timeoutMs = 4000, input = null) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const options = getOpenAutocompleteOptions(input);
      if (options.length > 0) return options;
      await sleep(150);
    }
    return [];
  }

  async function selectAutocompleteMatch(input, title, label, timeoutMs = 2500) {
    const originalQuery = String(title || "").replace(/\s+/g, " ").trim();
    const fallbackQuery = originalQuery.replace(/\s*\([^()]*\)\s*$/, "").trim();
    const queries = fallbackQuery && fallbackQuery !== originalQuery
      ? [originalQuery, fallbackQuery]
      : [originalQuery];

    for (const query of queries) {
      if (!query) continue;
      await typeInMUIAutocomplete(input, query);
      const options = await waitForAutocompleteOptions(timeoutMs, input);
      const matchingOptions = getMatchingAutocompleteOptions(options, query);
      const normalizedQuery = query.toLowerCase().replace(/\s+/g, " ").trim();
      const exactOptions = matchingOptions.filter((option) =>
        (option.innerText || option.textContent || "").toLowerCase().replace(/\s+/g, " ").trim() === normalizedQuery
      );

      if (exactOptions.length === 1) {
        exactOptions[0].click();
        markProductNotFound(input, false);
        await sleep(300);
        return true;
      }
      if (matchingOptions.length === 1) {
        matchingOptions[0].click();
        markProductNotFound(input, false);
        await sleep(300);
        return true;
      }
      if (matchingOptions.length > 1) {
        throw new Error(`พบ ${label} "${title}" หลายรายการ กรุณาเลือกให้ตรงกับข้อมูลต้นทาง`);
      }
    }

    console.warn(`[iHAVECPU] Could not find ${label}; skipping "${title}"`);
    await closeAutocompleteDropdown(input);
    setNativeInputValue(input, originalQuery);
    markProductNotFound(input, true);
    return false;
  }

  // Helper: map text to component category
  function detectComponentCategory(title) {
    const t = String(title || "").trim();
    const explicitCategory = getExplicitComponentCategory(t);
    if (explicitCategory) return explicitCategory;
    if (/AMD\s+RYZEN|INTEL\s+CORE|CPU\s|CORE\s+I[3579]|RYZEN\s+[3579]|PENTIUM|CELERON/i.test(t)) return "CPU";
    if (/COOLER|COOLING|AIO|หม้อน้ำ|ชุดน้ำ|พัดลมซีพียู/i.test(t)) return "Cooling System";
    if (/\b(?:B760|B650|B550|A520|Z790|Z890|X670|X870|H610|H510|B450|A320|MAINBOARD|MB)\b/i.test(t)) return "Mainboard";
    if (/\b(?:RTX|GTX|RADEON|RX\s*\d{4}|GEFORCE|VGA|GRAPHIC\s*CARD)\b/i.test(t)) return "Graphic card";
    if (/\b(?:DDR4|DDR5|MEMORY|RAM)\b|\b\d+GB\s*(?:3200|3600|4800|5200|5600|6000|6400)MHz\b/i.test(t)) return "Memory";
    if (/\b(?:M\.2|NVME|SSD|SATA|STORAGE|HARD\s*DISK|HDD|500GB|1TB|2TB|256GB|512GB|4TB)\b/i.test(t)) return "Storage";
    if (/\b(?:POWER\s*SUPPLY|PSU|\d{3,4}W\s*(?:\(80\+[^)]*\)|80\+)?)\b/i.test(t)) return "Power Supply";
    if (/\b(?:CASE|เคส)\b/i.test(t)) return "Case";
    if (/\b(?:MONITOR|จอ|HZ|IPS|VA|OLED|23\.|24\.|27\.|32\.|100HZ|144HZ|165HZ|180HZ|240HZ)\b/i.test(t)) return "Monitor";
    return "Accessory";
  }

  function getExplicitComponentCategory(title) {
    const text = String(title || "").replace(/\s+/g, " ").trim();
    const prefix = text.match(/^\s*(MONITOR|CASE|POWER\s*SUPPLY|PSU|STORAGE|SSD|MEMORY|RAM|GRAPHIC\s*CARD|VGA|MAINBOARD|COOLING\s*SYSTEM|CS|CPU)\s*(?:\(([^)]*)\))?/i);
    if (!prefix) return "";

    const category = prefix[1].toUpperCase().replace(/\s+/g, " ");
    const qualifier = String(prefix[2] || "").toLowerCase();
    if (category === "MONITOR") return "Monitor";
    if (category === "CASE") return "Case";
    if (category === "POWER SUPPLY" || category === "PSU") return "Power Supply";
    if (category === "STORAGE" || category === "SSD") return "Storage";
    if (category === "MEMORY" || category === "RAM") return "Memory";
    if (category === "GRAPHIC CARD" || category === "VGA") return "Graphic card";
    if (category === "MAINBOARD") return "Mainboard";
    if (category === "COOLING SYSTEM" || category === "CS") return "Cooling System";
    if (category === "CPU") return "CPU";
    if (/ram|memory|แรม/.test(qualifier)) return "Memory";
    if (/ssd|storage|เก็บข้อมูล/.test(qualifier)) return "Storage";
    if (/vga|graphic|การ์ดจอ/.test(qualifier)) return "Graphic card";
    if (/psu|power/.test(qualifier)) return "Power Supply";
    if (/cooling|cooler|ชุดน้ำ|ซิงค์ลม/.test(qualifier)) return "Cooling System";
    if (/mainboard|เมนบอร์ด/.test(qualifier)) return "Mainboard";
    if (/case|เคส/.test(qualifier)) return "Case";
    if (/monitor|จอ/.test(qualifier)) return "Monitor";
    return "";
  }

  function getComponentCategoryAliases(category) {
    const aliases = {
      CPU: ["cpu"],
      "Cooling System": ["cooling system", "cooler", "cs"],
      Mainboard: ["mainboard"],
      "Graphic card": ["graphic card", "vga"],
      Memory: ["memory", "ram"],
      Storage: ["storage", "ssd"],
      "Power Supply": ["power supply", "psu"],
      Case: ["case"],
      Monitor: ["monitor"],
      Accessory: ["accessory"]
    };
    return aliases[category] || [category.toLowerCase()];
  }

  function componentCategoryMatches(text, category) {
    const normalizedText = String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
    const explicitCategory = getExplicitComponentCategory(normalizedText);
    if (explicitCategory) return explicitCategory === category;
    return getComponentCategoryAliases(category).some((alias) => {
      if (alias.length <= 3) {
        return new RegExp(`(^|[^a-z0-9])${alias}([^a-z0-9]|$)`, "i").test(normalizedText);
      }
      return normalizedText.includes(alias);
    });
  }

  function isVisibleControl(input) {
    const rect = input.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function findUpgradeButtonAndScope(category) {
    const componentInput = document.getElementById(category);
    if (!componentInput) throw new Error(`หาไม่พบช่องสินค้าเดิมหมวด ${category}`);

    let scope = componentInput.parentElement;
    for (let depth = 0; scope && scope !== document.body && depth < 8; depth++, scope = scope.parentElement) {
      const buttons = [...scope.querySelectorAll("button")].filter((button) =>
        /^อั[พฟ]เกรด$/i.test((button.innerText || button.textContent || "").trim())
      );
      if (buttons.length === 1 && componentCategoryMatches(scope.innerText || "", category)) {
        return { button: buttons[0], scope, componentInput };
      }
    }

    throw new Error(`หาไม่พบปุ่มอัปเกรดในรายการหมวด ${category}`);
  }

  function getUpgradeInputCandidates(scope, componentInput, previousInputs, category) {
    const newInputs = [...document.querySelectorAll('input[type="text"], input:not([type])')]
      .filter((input) => !previousInputs.has(input) && isVisibleControl(input));
    const upgradeInputs = newInputs.filter((input) => {
      const description = [
        input.id,
        input.name,
        input.placeholder,
        input.getAttribute("aria-label")
      ].filter(Boolean).join(" ");
      return /อั[พฟ]เกรด|upgrade/i.test(description) && componentCategoryMatches(description, category);
    });
    if (upgradeInputs.length === 1) return upgradeInputs;
    if (upgradeInputs.length > 1) return upgradeInputs;

    if (scope.isConnected) {
      const scopedInputs = [...scope.querySelectorAll('input[type="text"], input:not([type])')]
        .filter((input) => input !== componentInput && newInputs.includes(input));
      if (scopedInputs.length > 0) return scopedInputs;
    }
    return newInputs.length === 1 ? newInputs : [];
  }

  function createUpgradeSearchQueries(title) {
    const query = String(title || "").replace(/\s+/g, " ").trim();
    const fallbackQuery = query.replace(/\s*\([^()]*\)\s*$/, "").trim();
    return fallbackQuery && fallbackQuery !== query ? [query, fallbackQuery] : [query];
  }

  async function selectUpgradeItem(input, item) {
    const queries = createUpgradeSearchQueries(item.rawTitle || item.title);
    for (const query of queries) {
      await typeInMUIAutocomplete(input, query);
      const options = await waitForAutocompleteOptions(1800, input);
      const matches = getMatchingAutocompleteOptions(options, query);
      const exactMatches = matches.filter((option) =>
        (option.innerText || option.textContent || "").toLowerCase().replace(/\s+/g, " ").trim() ===
        query.toLowerCase().replace(/\s+/g, " ").trim()
      );
      const candidates = exactMatches.length > 0 ? exactMatches : matches;
      if (candidates.length === 1) {
        candidates[0].click();
        markProductNotFound(input, false);
        await sleep(300);
        return true;
      }
      if (candidates.length > 1) {
        throw new Error(`พบสินค้าอัปเกรด "${item.rawTitle || item.title}" หลายรายการ กรุณาตรวจสอบและเลือกด้วยตนเอง`);
      }
    }
    const originalTitle = String(item.rawTitle || item.title || "").replace(/\s+/g, " ").trim();
    await closeAutocompleteDropdown(input);
    setNativeInputValue(input, originalTitle);
    markProductNotFound(input, true);
    return false;
  }

  async function fillUpgradeItem(item) {
    const rawTitle = item.rawTitle || String(item.title || "").replace(/^\+?(?:อั[พฟ]เกรด|ทดแทน)\s*/i, "");
    const category = item.category ? detectComponentCategory(item.category) : detectComponentCategory(rawTitle);
    const { button, scope, componentInput } = findUpgradeButtonAndScope(category);
    const previousInputs = new Set([...document.querySelectorAll('input[type="text"], input:not([type])')]
      .filter(isVisibleControl));

    button.click();
    const startedAt = Date.now();
    let upgradeInputs = [];
    while (Date.now() - startedAt < 3000 && upgradeInputs.length === 0) {
      upgradeInputs = getUpgradeInputCandidates(scope, componentInput, previousInputs, category);
      if (upgradeInputs.length === 0) await sleep(100);
    }
    if (upgradeInputs.length !== 1) {
      throw new Error(`พบช่องอัปเกรดหมวด ${category} ไม่ชัดเจน (${upgradeInputs.length} ช่อง)`);
    }

    const selected = await selectUpgradeItem(upgradeInputs[0], item);
    if (!selected) return false;

    const quantity = Math.max(1, Number(item.qty) || 1);
    if (quantity > 1) {
      let quantityInput = null;
      let quantityScope = upgradeInputs[0].parentElement;
      for (let depth = 0; quantityScope && quantityScope !== scope.parentElement && depth < 6; depth++, quantityScope = quantityScope.parentElement) {
        const quantityInputs = [...quantityScope.querySelectorAll('input[type="number"], input[name*="qty" i], input[placeholder*="จำนวน"]')]
          .filter((input) => input !== upgradeInputs[0] && isVisibleControl(input));
        if (quantityInputs.length === 1) {
          quantityInput = quantityInputs[0];
          break;
        }
      }
      if (!quantityInput) throw new Error(`ไม่พบช่องจำนวนของสินค้าอัปเกรด "${rawTitle}"`);
      setNativeInputValue(quantityInput, quantity);
    }
    return true;
  }

  function normalizeThaiAreaName(value) {
    const cleaned = String(value || "")
      .replace(/\s+/g, " ")
      .replace(/^(?:ตำบล|ต\.|แขวง|อำเภอ|อ\.|เขต|จังหวัด|จ\.)\s*/i, "")
      .trim()
      .toLowerCase();
    if (/^(?:กทม\.?|กรุงเทพฯ?|กรุงเทพมหานคร)$/.test(cleaned)) {
      return "กรุงเทพมหานคร";
    }
    return cleaned;
  }

  function buildShirtStandaloneItem(shirtSize, existingItems = []) {
    const cleanSize = String(shirtSize || "")
      .replace(/\s+/g, " ")
      .replace(/^(?:ไซส์)?เสื้อ\s*/i, "")
      .trim();
    if (!cleanSize || /^(?:ไม่ระบุ|-|none)$/i.test(cleanSize)) return null;
    const title = `เสื้อ ${cleanSize}`;
    const alreadyExists = existingItems.some((item) =>
      String(item?.title || "").replace(/\s+/g, " ").trim().toLowerCase() === title.toLowerCase()
    );
    if (alreadyExists) return null;
    return {
      title,
      qty: 1,
      customText: true
    };
  }

  async function fillCustomerData({
    customerName = "",
    phoneNumber = "",
    address = "",
    postalCode = "",
    postalArea = "",
    subdistrict = "",
    district = "",
    province = "",
    deliveryMode = "",
    useSourceAddress = false
  } = {}) {
    console.log("[iHAVECPU] Filling customer and address fields...", {
      customerName,
      phoneNumber,
      deliveryMode,
      address,
      postalCode,
      postalArea,
      subdistrict,
      district,
      province,
      useSourceAddress
    });

    const cleanName = String(customerName || "").trim();
    const cleanPhone = String(phoneNumber || "").trim();
    const cleanAddress = String(address || "").trim();
    const cleanPostalArea = String(postalArea || "").trim();

    if (useSourceAddress && !["delivery", "pickup"].includes(deliveryMode)) {
      throw new Error("ตรวจสอบไม่พบสถานะจัดส่งหรือรับที่สาขาจากข้อมูลต้นทาง กรุณาเลือกสถานะแล้วลองอีกครั้ง");
    }

    const contactInput = document.querySelector('input[name="contact"]');
    if (!contactInput) throw new Error("หาไม่พบช่องชื่อผู้ติดต่อ");
    const contactValue = useSourceAddress
      ? (deliveryMode === "pickup" ? "รับเองสาขานครนายก" : cleanName)
      : "";
    setNativeInputValue(contactInput, contactValue);

    const fnInput = document.querySelector('input[name="firstname"]');
    if (!fnInput) throw new Error("หาไม่พบช่องชื่อ");
    setNativeInputValue(fnInput, cleanName);

    const lnInput = document.querySelector('input[name="lastname"]');
    if (lnInput) setNativeInputValue(lnInput, "");

    const phoneInput = document.querySelector('input[name="phoneNumber"]');
    if (!phoneInput) throw new Error("หาไม่พบช่องหมายเลขโทรศัพท์");
    setNativeInputValue(phoneInput, cleanPhone);

    const addressInput = document.querySelector('input[name="address"], textarea[name="address"]');
    if (!addressInput) throw new Error("หาไม่พบช่องที่อยู่");
    const setAddressValue = (value) => addressInput instanceof HTMLTextAreaElement
      ? setNativeTextareaValue(addressInput, value)
      : setNativeInputValue(addressInput, value);
    const addressValue = useSourceAddress
      ? (deliveryMode === "pickup" ? "รับเองสาขานครนายก" : cleanAddress)
      : "";
    setAddressValue(addressValue);

    const expectedCustomerFields = [
      [contactInput, contactValue, "ชื่อผู้ติดต่อ"],
      [fnInput, cleanName, "ชื่อ"],
      [phoneInput, cleanPhone, "หมายเลขโทรศัพท์"],
      [addressInput, addressValue, "ที่อยู่"]
    ];

    const zipInput = document.querySelector('input[placeholder="รหัสไปรษณีย์"], input[name="zipcode"]');
    const provinceInput = document.querySelector('input[placeholder="จังหวัด"], input[name="province"]');
    const districtInput = document.querySelector('input[placeholder="เขต/อำเภอ"], input[name="district"]');
    const subdistrictInput = document.querySelector('input[placeholder="แขวง/ตำบล"], input[name="subdistrict"]');
    if (!zipInput || !provinceInput || !districtInput || !subdistrictInput) {
      throw new Error("หาไม่พบช่องข้อมูลพื้นที่จัดส่ง");
    }

    // Always clear previous values so no stale address/postcode remains
    setNativeInputValue(zipInput, "");
    setNativeInputValue(provinceInput, "");
    setNativeInputValue(districtInput, "");
    setNativeInputValue(subdistrictInput, "");

    const expectedAddress = [];
    if (useSourceAddress) {
      const isPickup = deliveryMode === "pickup";
      const postalFromField = String(postalCode || "").replace(/\D/g, "");
      const postalFromArea = cleanPostalArea.match(/\b(\d{5})\b/)?.[1] || "";
      const sourcePostalCode = isPickup ? "26130" : (postalFromField || postalFromArea);

      if (!sourcePostalCode) {
        throw new Error("ไม่พบรหัสไปรษณีย์ต้นทาง กรุณาตรวจสอบข้อมูลจัดส่งก่อนลองอีกครั้ง");
      }
      if (!isPickup && sourcePostalCode.length !== 5) {
        throw new Error(`รหัสไปรษณีย์ต้นทางไม่ถูกต้อง: ${postalCode}`);
      }

      await typeInMUIAutocomplete(zipInput, sourcePostalCode);
      const addressOptions = await waitForAutocompleteOptions(5000, zipInput);
      const postcodeOptions = addressOptions.filter((option) => {
        const text = (option.innerText || option.textContent || "").replace(/\s+/g, " ").trim();
        return new RegExp(`(^|\\D)${sourcePostalCode}(\\D|$)`).test(text);
      });
      if (postcodeOptions.length === 0) {
        throw new Error(`ไม่พบพื้นที่สำหรับรหัสไปรษณีย์ ${sourcePostalCode} ในตัวเลือก`);
      }

      const sourceAreaText = `${cleanPostalArea} ${cleanAddress}`.replace(/\s+/g, " ").trim();
      const normalizedSourceAreaText = sourceAreaText.toLowerCase();
      const extractArea = (pattern) => normalizeThaiAreaName(sourceAreaText.match(pattern)?.[1] || "");
      const parseOptionAreas = (option) => {
        const text = (option.innerText || option.textContent || "").replace(/\s+/g, " ").trim();
        const parts = text.split(",").map((part) => part.trim());
        const rawProvince = (parts[2] || "").replace(new RegExp(`\\b${sourcePostalCode}\\b`, "g"), "").trim();
        return {
          option,
          text,
          subdistrict: normalizeThaiAreaName(parts[0]),
          district: normalizeThaiAreaName(parts[1]),
          province: normalizeThaiAreaName(rawProvince)
        };
      };

      const sourceSubdistrict = normalizeThaiAreaName(subdistrict) ||
        extractArea(/(?:^|[\s,/»>›|•·])(?:ตำบล|ต\.|แขวง)\s*([^,\s/»>›|•·]+)/i);
      const sourceDistrict = normalizeThaiAreaName(district) ||
        extractArea(/(?:^|[\s,/»>›|•·])(?:อำเภอ|อ\.|เขต)\s*([^,\s/»>›|•·]+)/i);
      const sourceProvince = normalizeThaiAreaName(province) ||
        extractArea(/(?:^|[\s,/»>›|•·])(?:จังหวัด|จ\.)\s*([^,\s/»>›|•·]+)/i);

      const sourceAreaParts = cleanPostalArea
        .split(/[,/»>›|•·]+/)
        .map((part) => normalizeThaiAreaName(part.replace(new RegExp(`\\b${sourcePostalCode}\\b`, "g"), "")))
        .filter(Boolean);
      const fallbackSubdistrict = sourceAreaParts.length >= 2 ? sourceAreaParts[0] : "";
      const fallbackDistrict = sourceAreaParts.length >= 2 ? sourceAreaParts[1] : "";
      const fallbackProvince = sourceAreaParts.length >= 3 ? sourceAreaParts[2] : "";

      const matchedSourceSubdistrict = isPickup ? "หนองแสง" : (sourceSubdistrict || fallbackSubdistrict);
      const matchedSourceDistrict = isPickup ? "ปากพลี" : (sourceDistrict || fallbackDistrict);
      const matchedSourceProvince = isPickup ? "นครนายก" : (sourceProvince || fallbackProvince);

      const parsedOptions = postcodeOptions.map(parseOptionAreas);
      const districtMatches = (area, targetDistrict) => {
        if (!targetDistrict) return true;
        if (area.district === targetDistrict) return true;
        if (targetDistrict === "เมือง" && area.province && area.district === `เมือง${area.province}`) return true;
        return false;
      };

      // Tier 1: Exact match against structured/parsed subdistrict, district, province
      let areaMatches = parsedOptions.filter((area) => {
        const hasNamedArea = Boolean(matchedSourceSubdistrict || matchedSourceDistrict);
        const hasSubdistrict = matchedSourceSubdistrict ? area.subdistrict === matchedSourceSubdistrict : true;
        const hasDistrict = districtMatches(area, matchedSourceDistrict);
        const hasProvince = !matchedSourceProvince || area.province === matchedSourceProvince;
        return hasNamedArea && hasSubdistrict && hasDistrict && hasProvince;
      });

      // Tier 2 (delivery only): Both subdistrict and district appear in source area/address text
      if (!isPickup && areaMatches.length === 0 && normalizedSourceAreaText) {
        areaMatches = parsedOptions.filter((area) =>
          area.subdistrict && area.district &&
          normalizedSourceAreaText.includes(area.subdistrict) &&
          normalizedSourceAreaText.includes(area.district) &&
          (!matchedSourceProvince || area.province === matchedSourceProvince)
        );
      }

      // Tier 3 (delivery only): Subdistrict appears in source area/address text
      if (!isPickup && areaMatches.length === 0 && normalizedSourceAreaText) {
        areaMatches = parsedOptions.filter((area) =>
          area.subdistrict &&
          normalizedSourceAreaText.includes(area.subdistrict) &&
          (!matchedSourceDistrict || districtMatches(area, matchedSourceDistrict)) &&
          (!matchedSourceProvince || area.province === matchedSourceProvince)
        );
      }

      // Tier 4 (delivery only): Postcode uniquely maps to a single option with no contradiction
      if (!isPickup && areaMatches.length === 0 && parsedOptions.length === 1) {
        const sole = parsedOptions[0];
        const contradictsSub = matchedSourceSubdistrict && sole.subdistrict && sole.subdistrict !== matchedSourceSubdistrict;
        const contradictsDist = matchedSourceDistrict && sole.district && !districtMatches(sole, matchedSourceDistrict);
        const contradictsProv = matchedSourceProvince && sole.province && sole.province !== matchedSourceProvince;
        if (!contradictsSub && !contradictsDist && !contradictsProv) {
          areaMatches = [sole];
        }
      }

      if (areaMatches.length !== 1) {
        const reason = areaMatches.length === 0
          ? isPickup
            ? "ไม่พบพื้นที่รับสินค้าที่กำหนดในรายการรหัสไปรษณีย์"
            : "ไม่พบชื่อตำบลที่ตรงกับข้อมูลต้นทาง"
          : "พบหลายตำบลที่ตรงกัน จึงไม่สามารถเลือกให้อัตโนมัติได้";
        throw new Error(`${reason} กรุณาเลือกตำบลและรหัสไปรษณีย์ด้วยตนเอง แล้วจึงกดลงเครื่องอีกครั้ง`);
      }

      const matchingAddress = areaMatches[0];
      matchingAddress.option.click();
      if (isPickup) {
        expectedAddress.push(
          [provinceInput, "นครนายก", "จังหวัด"],
          [districtInput, "ปากพลี", "เขต/อำเภอ"],
          [subdistrictInput, "หนองแสง", "แขวง/ตำบล"]
        );
      } else {
        if (matchingAddress.province) expectedAddress.push([provinceInput, matchingAddress.province, "จังหวัด"]);
        if (matchingAddress.district) expectedAddress.push([districtInput, matchingAddress.district, "เขต/อำเภอ"]);
        if (matchingAddress.subdistrict) expectedAddress.push([subdistrictInput, matchingAddress.subdistrict, "แขวง/ตำบล"]);
      }
      expectedAddress.push([zipInput, sourcePostalCode, "รหัสไปรษณีย์"]);
    }

    const addressReadyAt = Date.now();
    const hasExpectedValue = ([input, value, label]) => {
      const actual = String(input.value || "").trim();
      if (label === "รหัสไปรษณีย์") return actual.includes(value);
      return normalizeThaiAreaName(actual) === normalizeThaiAreaName(value);
    };
    while (Date.now() - addressReadyAt < 3000 && expectedAddress.some((expected) => !hasExpectedValue(expected))) {
      await sleep(100);
    }
    const incorrectAddress = expectedAddress.find((expected) => !hasExpectedValue(expected));
    if (incorrectAddress) {
      throw new Error(`เลือกรหัสไปรษณีย์แล้ว แต่ช่อง${incorrectAddress[2]}ไม่ตรงกับ ${incorrectAddress[1]}`);
    }

    const customerFieldsReadyAt = Date.now();
    while (Date.now() - customerFieldsReadyAt < 3000 &&
      expectedCustomerFields.some(([input, value]) => String(input.value || "").trim() !== String(value).trim())) {
      await sleep(100);
    }
    const incorrectCustomerField = expectedCustomerFields.find(([input, value]) =>
      String(input.value || "").trim() !== String(value).trim()
    );
    if (incorrectCustomerField) {
      throw new Error(`กรอกข้อมูลแล้วแต่ช่อง${incorrectCustomerField[2]}ยังไม่ตรงกับข้อมูลต้นทาง`);
    }
  }

  // Fill only source-provided price and note fields.
  function fillPricing({ totalPrice, deposit, note = "", updateDepositAndCod = true }) {
    console.log("[iHAVECPU] Filling source-provided price and note fields...", { totalPrice, deposit, note });

    const noteInput = document.querySelector('textarea[name="note"], input[name="note"]');
    if (note && !noteInput) throw new Error("หาไม่พบช่องหมายเหตุสำหรับส่วนลดรับเอง");
    if (noteInput) {
      if (noteInput.tagName === "TEXTAREA") setNativeTextareaValue(noteInput, note);
      else setNativeInputValue(noteInput, note);
    }

    // Total Price
    const totalInput = document.querySelector('input[name="totalpriceall"]');
    const hasTotalPrice = totalPrice !== undefined && totalPrice !== null && String(totalPrice).trim() !== "";
    if (hasTotalPrice && !totalInput) throw new Error("หาไม่พบช่องราคารวมทั้งหมด");
    if (totalInput) setNativeInputValue(totalInput, hasTotalPrice ? totalPrice : "");

    // Deposit (จ่ายมัดจำ)
    if (!updateDepositAndCod) return;

    const depositInput = document.querySelector('input[name="deposit"]');
    const hasDeposit = deposit !== undefined && deposit !== null && String(deposit).trim() !== "";
    const numDeposit = hasDeposit ? parseFloat(String(deposit).replace(/,/g, "")) : NaN;
    const numTotal = hasTotalPrice ? parseFloat(String(totalPrice).replace(/,/g, "")) : NaN;
    if (hasDeposit && !depositInput) throw new Error("หาไม่พบช่องยอดมัดจำ");
    if (depositInput) setNativeInputValue(depositInput, hasDeposit && Number.isFinite(numDeposit) ? numDeposit : "");

    // COD (เก็บปลายทาง)
    // เก็บปลายทาง คือราคาที่หักมัดจำหักส่วนลดแล้ว ส่วนราคารวมทั้งหมดจะไม่หักจากมัดจำ ถ้าลูกค้าชำระเต็มจำนวนหรือยอดมัดจำเท่ายอดสินค้าแล้วไม่ต้องใส่ยอดเก็บปลายทาง
    const codInput = document.querySelector('input[name="cod"]');
    const canCalculateCod = hasTotalPrice && hasDeposit && Number.isFinite(numTotal) && Number.isFinite(numDeposit);
    if (canCalculateCod && !codInput) throw new Error("หาไม่พบช่องยอดเก็บปลายทาง");
    if (codInput) {
      const remainingBalance = canCalculateCod ? Math.max(0, numTotal - numDeposit) : 0;
      setNativeInputValue(codInput, canCalculateCod && remainingBalance > 0 ? remainingBalance : "");
    }
  }

  async function setStandaloneProductQuantity(nameInput, rowIndex, requestedQuantity, title) {
    const quantity = Math.max(1, Number(requestedQuantity) || 1);
    const quantityInput = document.querySelector(`input[name="addProductField[${rowIndex}].qty"]`);
    if (quantityInput) {
      setNativeInputValue(quantityInput, quantity);
      return;
    }

    let scope = nameInput?.parentElement;
    let quantityGroup = null;
    for (let depth = 0; scope && scope !== document.body && depth < 8; depth++, scope = scope.parentElement) {
      const groups = [...scope.querySelectorAll('[role="group"][aria-label*="button group"], .MuiButtonGroup-root')];
      if (groups.length === 1) {
        quantityGroup = groups[0];
        break;
      }
      if (groups.length > 1) break;
    }

    if (quantityGroup) {
      const buttons = [...quantityGroup.querySelectorAll("button")];
      const valueButton = buttons.find((button) => /^\d+$/.test((button.innerText || button.textContent || "").trim()));
      const decrementButton = buttons[0];
      const incrementButton = buttons[buttons.length - 1];
      if (valueButton) {
        let currentQuantity = Number((valueButton.innerText || valueButton.textContent || "").trim());
        while (currentQuantity < quantity && incrementButton && !incrementButton.disabled) {
          incrementButton.click();
          currentQuantity++;
          await sleep(100);
        }
        while (currentQuantity > quantity && decrementButton && !decrementButton.disabled) {
          decrementButton.click();
          currentQuantity--;
          await sleep(100);
        }
        if (currentQuantity === quantity) return;
      }
    }

    if (quantity > 1) {
      throw new Error(`ไม่พบช่องจำนวนของสินค้า "${title}"`);
    }
  }

  async function addStandaloneProduct(item) {
    const addButton = [...document.querySelectorAll("button")].find((button) =>
      /^\+?\s*เพิ่มสินค้าเพิ่มเติม$/i.test((button.innerText || button.textContent || "").replace(/\s+/g, " ").trim())
    );
    if (!addButton) throw new Error("หาไม่พบปุ่มเพิ่มสินค้าเพิ่มเติม");

    const getAddProductNameInputs = () => [
      ...document.querySelectorAll('input[id^="addProductField["][id$="].name"], input[name^="addProductField["][name$="].name"]')
    ];
    const existingInputs = new Set(getAddProductNameInputs());
    const existingKeys = new Set([...existingInputs].map((input) => input.id || input.name));
    const previousCount = existingInputs.size;

    addButton.click();
    const waitStartedAt = Date.now();
    let newNameInputs = [];
    while (Date.now() - waitStartedAt < 3000) {
      const currentInputs = getAddProductNameInputs();
      newNameInputs = currentInputs.filter((input) => {
        const key = input.id || input.name;
        return !existingInputs.has(input) && (!key || !existingKeys.has(key));
      });
      if (newNameInputs.length > 0) break;
      if (currentInputs.length > previousCount) {
        newNameInputs = [currentInputs[currentInputs.length - 1]];
        break;
      }
      await sleep(100);
    }
    if (newNameInputs.length === 0) {
      throw new Error(`เพิ่มช่องสินค้าเพิ่มเติมสำหรับ "${item.title}" ไม่สำเร็จ`);
    }
    // Always target the newly appended (latest) row, never hardcoded to row 0
    const nameInput = newNameInputs[newNameInputs.length - 1];
    const keySource = nameInput.id || nameInput.name || "";
    const rowIndex = Number(keySource.match(/^addProductField\[(\d+)\]\.name$/)?.[1]);
    if (!Number.isInteger(rowIndex)) throw new Error(`อ่านหมายเลขช่องสินค้าเพิ่มเติมสำหรับ "${item.title}" ไม่สำเร็จ`);

    if (item.customText === true) {
      setNativeInputValue(nameInput, item.title);
      await sleep(80);
      if (String(nameInput.value || "").trim() !== String(item.title || "").trim()) {
        await typeInMUIAutocomplete(nameInput, item.title);
        await closeAutocompleteDropdown(nameInput);
      }
      await setStandaloneProductQuantity(nameInput, rowIndex, 1, item.title);
      return true;
    }

    const matched = await selectAutocompleteMatch(nameInput, item.title, "สินค้าเพิ่มเติม");
    if (!matched) {
      return false;
    }

    const quantity = Number(item.qty || 1);
    if (quantity > 1) {
      await setStandaloneProductQuantity(nameInput, rowIndex, quantity, item.title);
    }

    if (item.price !== undefined && item.price !== null && String(item.price).trim() !== "") {
      const priceInput = document.querySelector(`input[name="addProductField[${rowIndex}].price"]`);
      if (!priceInput) throw new Error(`ไม่พบช่องราคาของสินค้า "${item.title}"`);
      setNativeInputValue(priceInput, item.price);
    }
    return true;
  }

  async function setComponentQuantity(componentInput, requestedQuantity) {
    const quantity = Math.max(1, Number(requestedQuantity) || 1);
    if (quantity === 1) return;
    if (quantity > 100) throw new Error(`จำนวนสินค้าเกินขอบเขตที่รองรับ (${quantity})`);

    const row = componentInput.closest(".MuiGrid2-root");
    const quantityGroup = row?.querySelector('[role="group"][aria-label*="button group"]');
    const buttons = quantityGroup ? [...quantityGroup.querySelectorAll("button")] : [];
    const valueButton = buttons.find((button) => /^\d+$/.test((button.innerText || button.textContent || "").trim()));
    const incrementButton = buttons[buttons.length - 1];
    if (!valueButton || !incrementButton) {
      throw new Error(`หาไม่พบปุ่มปรับจำนวนสินค้าในหมวด ${componentInput.id}`);
    }

    let currentQuantity = Number((valueButton.innerText || valueButton.textContent || "").trim());
    while (currentQuantity < quantity) {
      if (incrementButton.disabled) {
        throw new Error(`ปรับจำนวนสินค้าในหมวด ${componentInput.id} ไม่ได้`);
      }
      incrementButton.click();
      currentQuantity++;
      await sleep(100);
    }
  }

  // Fill the selected base spec, upgrades, standalone items, shirt, pricing, and source customer data.
  async function handleProcomOrder(data) {
    const {
      baseSpecTitle,
      hasCustomerPanel = true,
      customerName = "",
      phoneNumber = "",
      address = "",
      postalCode = "",
      postalArea = "",
      subdistrict = "",
      district = "",
      province = "",
      deliveryMode = "",
      shirtSize = "",
      totalPrice,
      deposit,
      note = "",
      upgradedItems = [],
      standaloneItems = []
    } = data;

    await waitForFormReady('input[name="firstname"], #proset', 8000);

    const procomRadio = document.querySelector('input[value="procom"]');
    if (procomRadio && !procomRadio.checked) {
      const label = procomRadio.closest("label") || procomRadio;
      label.click();
      await sleep(400);
    }

    const prosetInput = document.getElementById("proset");
    if (!prosetInput) {
      throw new Error("หาไม่พบช่องค้นหาโปรคอมเซต (id='proset')");
    }

    // ดึงเฉพาะรหัสสเป็ค เช่น "DEC26-D4-003"
    const codeMatch = (baseSpecTitle || "").match(/\b([A-Z]{3}\d{2}-[A-Z0-9]+-\d+)\b/i) ||
      (baseSpecTitle || "").match(/\b([A-Z0-9]+-[A-Z0-9]+-[A-Z0-9]+)\b/i) ||
      (baseSpecTitle || "").match(/\b([A-Z0-9]+-[A-Z0-9]+)\b/i);
    const specCode = codeMatch ? codeMatch[1].trim() : (baseSpecTitle || "").split(/\s+/)[0].trim();

    console.log("[iHAVECPU] Searching proset with code:", specCode);
    const codeWithThreeDigitSuffix = specCode.match(/^(.*-)(\d{3})$/);
    if (codeWithThreeDigitSuffix) {
      await typeInMUIAutocomplete(prosetInput, codeWithThreeDigitSuffix[1]);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set ||
        function (v) { this.value = v; };
      let expectedPrefix = codeWithThreeDigitSuffix[1];
      for (const digit of codeWithThreeDigitSuffix[2]) {
        expectedPrefix += digit;
        document.execCommand("insertText", false, digit);
        if (prosetInput.value !== expectedPrefix) {
          setter.call(prosetInput, expectedPrefix);
        }
        prosetInput.dispatchEvent(new Event("input", { bubbles: true }));
        prosetInput.dispatchEvent(new Event("change", { bubbles: true }));
        await sleep(150);
      }
    } else {
      await typeInMUIAutocomplete(prosetInput, specCode);
    }
    const prosetOptions = await waitForAutocompleteOptions(5000, prosetInput);
    if (prosetOptions.length === 0) {
      throw new Error(`ไม่พบรายการโปรคอมเซต "${specCode}" ในระบบ กรุณาตรวจสอบรหัสเซ็ต`);
    }
    const matchingProsets = getMatchingAutocompleteOptions(prosetOptions, specCode);
    if (matchingProsets.length !== 1) {
      throw new Error(matchingProsets.length > 1
        ? `พบโปรคอมเซต "${specCode}" หลายรายการ กรุณาเลือกเซ็ตที่ถูกต้องด้วยตนเอง`
        : `ผลค้นหาโปรคอมเซตไม่ตรงกับรหัส "${specCode}" กรุณาตรวจสอบและเลือกด้วยตนเอง`);
    }

    matchingProsets[0].click();
    // รอให้ฟอร์มโหลดชิ้นส่วนของเซ็ตให้เสร็จสมบูรณ์
    await sleep(1500);

    if (!Array.isArray(upgradedItems)) {
      throw new Error("ข้อมูลรายการอัปเกรดหรือทดแทนไม่ถูกต้อง");
    }
    const skippedUpgrades = [];
    for (const item of upgradedItems) {
      if (!item?.rawTitle && !item?.title) continue;
      const selected = await fillUpgradeItem(item);
      if (!selected) skippedUpgrades.push(item.rawTitle || item.title);
    }

    if (!Array.isArray(standaloneItems)) {
      throw new Error("ข้อมูลอุปกรณ์เสริมหรือสินค้าอิสระไม่ถูกต้อง");
    }
    const standaloneProducts = [...standaloneItems];
    const shirtItem = buildShirtStandaloneItem(shirtSize, standaloneProducts);
    if (shirtItem) standaloneProducts.push(shirtItem);

    const skippedStandaloneItems = [];
    for (const item of standaloneProducts) {
      if (activeAutomationRun?.stopRequested) throw new Error(STOPPED_ERROR);
      if (!item?.title?.trim()) {
        skippedStandaloneItems.push("ไม่มีชื่อสินค้าในข้อมูลต้นทาง");
        continue;
      }
      if (!await addStandaloneProduct(item)) skippedStandaloneItems.push(item.title);
    }

    fillPricing({ totalPrice, deposit, note });

    const useSourceAddress = Boolean(
      hasCustomerPanel !== false ||
      deliveryMode ||
      address ||
      postalCode ||
      postalArea
    );
    await fillCustomerData({
      customerName,
      phoneNumber,
      address,
      postalCode,
      postalArea,
      subdistrict,
      district,
      province,
      deliveryMode,
      useSourceAddress
    });

    const missingProducts = [...skippedUpgrades, ...skippedStandaloneItems];
    if (missingProducts.length) {
      showMissingProducts(missingProducts);
      showStatus(`กรอกข้อมูลเสร็จแล้ว แต่${formatMissingProducts(missingProducts).join(" | ")}`, true, 15000);
    } else {
      document.getElementById("ihc-missing-products-alert")?.remove();
      showStatus("✅ กรอกข้อมูลลงเครื่องลูกค้าหน้าร้านเรียบร้อยแล้ว — ไม่ได้กดบันทึก กรุณาตรวจสอบความถูกต้องด้วยตนเอง", false, 10000);
    }
  }

  // Requirement 6: DIY / Manual mode
  // Fill the DIY spec, standalone items, shirt (always appended last), pricing, and source customer data.
  async function handleDIYOrder(data) {
    const {
      parts = [],
      standaloneItems = [],
      hasCustomerPanel,
      customerName = "",
      phoneNumber = "",
      address = "",
      postalCode = "",
      postalArea = "",
      subdistrict = "",
      district = "",
      province = "",
      deliveryMode = "",
      shirtSize = "",
      totalPrice,
      deposit,
      note = ""
    } = data;

    await waitForFormReady('input[name="firstname"], input[value="manual"]', 8000);

    const manualRadio = document.querySelector('input[value="manual"]');
    if (manualRadio && !manualRadio.checked) {
      const label = manualRadio.closest("label") || manualRadio;
      label.click();
      await sleep(500);
    }

    // 2. Fill each DIY part into manual spec fields
    if (!Array.isArray(parts) || !Array.isArray(standaloneItems)) {
      throw new Error("ข้อมูลสินค้า DIY ไม่ถูกต้อง");
    }
    const standaloneProducts = [...standaloneItems];
    const skippedParts = [];
    for (const part of parts) {
      if (activeAutomationRun?.stopRequested) throw new Error(STOPPED_ERROR);
      const cat = detectComponentCategory(part.category || part.title || "");
      if (cat === "Accessory") {
        standaloneProducts.push({ title: part.title, price: part.price, qty: part.qty });
        continue;
      }
      console.log(`[iHAVECPU] Manual DIY Part: [${cat}] ${part.title} (${part.price})`);

      let catInput = document.getElementById(cat);
      if (!catInput) {
        catInput = [...document.querySelectorAll("input")].find((inp) => {
          const ph = (inp.placeholder || "").toLowerCase();
          return ph.includes(cat.toLowerCase());
        });
      }

      if (!catInput) throw new Error(`หาไม่พบช่องกรอกสินค้า DIY หมวด ${cat}`);
      const matched = await selectAutocompleteMatch(catInput, part.title, `สินค้า DIY หมวด ${cat}`);
      if (!matched) {
        skippedParts.push(part.title);
        continue;
      }

      await setComponentQuantity(catInput, part.qty);

      // Price input for category (name="CPU_price", etc.)
      const priceSelector = `input[name="${cat}_price"]`;
      const priceWaitStartedAt = Date.now();
      let priceInput = document.querySelector(priceSelector);
      while (!priceInput && Date.now() - priceWaitStartedAt < 3000) {
        await sleep(100);
        priceInput = document.querySelector(priceSelector);
      }
      if (!priceInput) throw new Error(`หาไม่พบช่องราคาสินค้า DIY หมวด ${cat}`);
      setNativeInputValue(priceInput, part.price ?? "");
    }

    // Append shirt AFTER all existing standalone items & Accessory parts so it is always the latest row
    const shirtItem = buildShirtStandaloneItem(shirtSize, standaloneProducts);
    if (shirtItem) standaloneProducts.push(shirtItem);

    for (const item of standaloneProducts) {
      if (activeAutomationRun?.stopRequested) throw new Error(STOPPED_ERROR);
      if (!item?.title?.trim()) continue;
      if (!await addStandaloneProduct(item)) skippedParts.push(item.title);
    }

    fillPricing({ totalPrice, deposit, note, updateDepositAndCod: false });

    const useSourceAddress = Boolean(
      hasCustomerPanel === true ||
      deliveryMode ||
      address ||
      postalCode ||
      postalArea
    );
    await fillCustomerData({
      customerName,
      phoneNumber,
      address,
      postalCode,
      postalArea,
      subdistrict,
      district,
      province,
      deliveryMode,
      useSourceAddress
    });

    if (skippedParts.length) {
      showMissingProducts(skippedParts);
      showStatus(`กรอกข้อมูลเสร็จแล้ว แต่${formatMissingProducts(skippedParts).join(" | ")}`, true, 15000);
    } else {
      document.getElementById("ihc-missing-products-alert")?.remove();
      showStatus("✅ กรอกข้อมูลจัดสเปกเอง (DIY) ลงเครื่องลูกค้าหน้าร้านเรียบร้อยแล้ว — ไม่ได้กดบันทึก กรุณาตรวจสอบความถูกต้องด้วยตนเอง", false, 10000);
    }
  }

  // Message listener from background
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "CHECK_SALE_ORDER_LOGIN") {
      const loginCheck = checkLoginState();
      sendResponse(loginCheck);
      return false;
    }

    if (message?.type === "POPULATE_SALE_ORDER_FROM_SPEC") {
      const loginCheck = checkLoginState();
      if (!loginCheck.isLoggedIn) {
        showStatus("⚠️ ยังไม่ได้เข้าสู่ระบบขายหน้าร้าน กรุณาเข้าสู่ระบบก่อน แล้วกดปุ่มลงเครื่องลูกค้าหน้าร้านอีกครั้ง", true, 8000);
        sendResponse({ ok: false, error: "ยังไม่ได้เข้าสู่ระบบขายหน้าร้าน กรุณาเข้าสู่ระบบก่อน" });
        return false;
      }

      runWithStopButton(() => handleProcomOrder(message.data || {}))
        .then(() => sendResponse({ ok: true }))
        .catch((err) => {
          const errorMessage = err.message || "เกิดข้อผิดพลาดในการกรอกข้อมูล";
          showStatus(errorMessage, errorMessage !== STOPPED_ERROR, 8000);
          sendResponse({ ok: false, error: errorMessage });
        });
      return true;
    }

    if (message?.type === "POPULATE_SALE_ORDER_FROM_DIY") {
      const loginCheck = checkLoginState();
      if (!loginCheck.isLoggedIn) {
        showStatus("⚠️ ยังไม่ได้เข้าสู่ระบบขายหน้าร้าน กรุณาเข้าสู่ระบบก่อน แล้วกดปุ่มลงเครื่องลูกค้าหน้าร้านอีกครั้ง", true, 8000);
        sendResponse({ ok: false, error: "ยังไม่ได้เข้าสู่ระบบขายหน้าร้าน กรุณาเข้าสู่ระบบก่อน" });
        return false;
      }

      runWithStopButton(() => handleDIYOrder(message.data || {}))
        .then(() => sendResponse({ ok: true }))
        .catch((err) => {
          const errorMessage = err.message || "เกิดข้อผิดพลาดในการกรอกข้อมูล DIY";
          showStatus(errorMessage, errorMessage !== STOPPED_ERROR, 8000);
          sendResponse({ ok: false, error: errorMessage });
        });
      return true;
    }

    return false;
  });
})();
