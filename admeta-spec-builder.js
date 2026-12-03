(() => {
  const currentExtVer = chrome?.runtime?.getManifest?.()?.version || "2.5.26";
  if (window.__ihavecpuAdmetaInstalled === currentExtVer && window.__ihavecpuAdmetaRuntimeAlive?.()) return;
  window.__ihavecpuAdmetaInstalled = currentExtVer;
  window.__ihavecpuAdmetaRuntimeAlive = () => Boolean(chrome?.runtime?.id);
  document.getElementById("ihavecpu-platform-calc-reset-btn")?.remove();
  document.getElementById("ihavecpu-platform-calc-reset-inline")?.remove();
  document.getElementById("ihavecpu-update-notice")?.remove();

  const INVALID_STAFF_MENU_RE = /(หน้าหลัก|การขาย|จัดสเป[กค]|ใบเสนอราคา|คำนวณ|ตั้งค่า|ออกจากระบบ|วันหยุด|ประกาศ|บัญชี|การเงิน|จัดการ|ขนส่ง|คำสั่งซื้อ|คลังไฟล์|พัสดุ|สินค้า|ใบแจ้งหนี้|แจ้งโอน|เจ้าหน้าที่|แอดมิน|สำนักงานใหญ่|สาขา|ออนไลน์|ค้นหา|ประวัติ|ฟีเจอร์|โหมด|ราคา|แพลตฟอร์ม|SpecBuddy|Inventory|Onsite|Service|RMA|Admin)/i;

  function isValidStaffName(raw) {
    const cleanName = String(raw || "").replace(/\s+/g, " ").trim();
    if (cleanName.length < 4 || cleanName.length > 40) return false;
    if (INVALID_STAFF_MENU_RE.test(cleanName)) return false;
    if (!/^[ก-๙a-zA-Z\s.]+$/.test(cleanName)) return false;
    const parts = cleanName.split(" ").filter(Boolean);
    if (parts.length < 2 || parts.length > 3) return false;
    if (parts.some((p) => /^(และ|หรือ|ของ|ใน|ที่|จาก|ไป)$/.test(p))) return false;
    return true;
  }

  function detectSidebarStaffInfo() {
    try {
      const aside = document.querySelector("aside, nav, [class*='sidebar'], header");
      if (!aside) return;
      const nodes = [...aside.querySelectorAll("span, p, div, strong, b, h4, h5, h6")]
        .filter((el) => el.children.length === 0 || el.querySelectorAll("span, div, p").length === 0)
        .map((el) => (el.textContent || "").replace(/\s+/g, " ").trim())
        .filter((t) => t.length >= 3 && t.length <= 45);
      const staffLine = nodes.find(isValidStaffName);
      const branchLine = nodes.find((t) =>
        /(สาขา|สำนักงานใหญ่|กทม|รามอินทรา|บางนา|รังสิต)/i.test(t) ||
        /^\d+\s*[-–]\s*[ก-๙]/u.test(t)
      );
      if (staffLine) {
        const cleanBranch = (branchLine || "").replace(/^[^\u0E00-\u0E7Fa-zA-Z0-9]+/, "").replace(/\s+/g, " ").trim();
        chrome.runtime.sendMessage({
          type: "SYNC_STAFF_INFO",
          staff: staffLine,
          branch: cleanBranch
        }).catch(() => {});
      }
    } catch {}
  }
  setTimeout(detectSidebarStaffInfo, 600);
  setTimeout(detectSidebarStaffInfo, 2000);
  setTimeout(detectSidebarStaffInfo, 8000);
  setInterval(detectSidebarStaffInfo, 30000);

  const ADMETA_SELECTORS = {
    customerMessage: [
      '.card[title*="ก๊อบปี้ข้อความ"] textarea',
      '[title*="ก๊อบปี้ข้อความ"] textarea',
      '[title*="คัดลอกข้อความ"] textarea',
      'textarea[readonly]',
      'textarea'
    ],
    mainSearch: [
      'input[placeholder*="พิมพ์ชื่อเซ็ต"]',
      'input[placeholder*="วางลิงก์ DIY"]',
      'input[placeholder*="งบประมาณ"]',
      'input[placeholder*="ชื่อเซ็ต"]',
      'input[placeholder*="30000"]',
      'input[placeholder*="SKU" i]',
      'input[placeholder*="ค้นหาเซ็ต"]',
      'input[placeholder*="ค้นหาสเป"]',
      'input[placeholder*="จัดสเป"]',
      'input[placeholder*="ค้นหา"]',
      'input[aria-label*="ค้นหา" i]',
      'input[aria-label*="DIY" i]',
      'input[aria-label*="เซ็ต" i]'
    ],
    loginPassword: 'input[type="password"]',
    diyParts: "tbody tr, [class*='part-row'], [class*='component-row'], [class*='spec-item']",
    resetButton: "button.bs-btn-reset, [class*='btn-reset']",
    calculateButton: "button.bs-btn-calc, [class*='btn-calc']",
    setResults: ["button.list-group-item-action", "[role='button']", "button", "a"]
  };

  function isSpecBuilderPage() {
    if (location.hostname !== "admeta.me") return false;
    if (/^\/admin\/spec-diy(?:\/|$)/i.test(location.pathname)) return false;
    if (/\/(?:admin\/)?spec-builder(?:-v\d+)?/i.test(location.pathname)) return true;
    const bodyText = document.body?.innerText || "";
    return /จัดสเป[กค]|Spec\s*Builder|ราคาสเป[กค]ตั้งต้น|สเป[กค]คอมพิวเตอร์ตั้งต้น/i.test(bodyText);
  }

  function isSpecDIYPage() {
    return location.hostname === "admeta.me" &&
      /^\/admin\/spec-diy\/[^/]+\/?$/i.test(location.pathname);
  }

  function isCleanSpecBuilderRoot() {
    return /^\/(?:admin\/)?spec-builder(?:-v\d+)?\/?$/i.test(location.pathname);
  }

  function isPlatformCalculatorPage() {
    if (location.hostname !== "admeta.me") return false;
    if (/\/(?:admin\/)?(?:platform\/calculator|calculator|platform-calculator)/i.test(location.pathname)) return true;
    const bodyText = document.body?.innerText || "";
    return /คำนวณราคา.*แพลตฟอร์ม|ราคาลงขายสุทธิ|เพิ่มคอมเซ็ต/i.test(bodyText);
  }

  function waitFor(predicate, timeoutMs, errorMessage) {
    return new Promise((resolve, reject) => {
      const startedAt = Date.now();
      const timer = setInterval(() => {
        try {
          const value = predicate();
          if (value) {
            clearInterval(timer);
            resolve(value);
          } else if (Date.now() - startedAt >= timeoutMs) {
            clearInterval(timer);
            reject(new Error(errorMessage));
          }
        } catch (error) {
          clearInterval(timer);
          reject(error);
        }
      }, 250);
    });
  }

  function isVisibleInput(el) {
    if (!el || el.disabled) return false;
    const type = (el.type || "text").toLowerCase();
    if (["hidden", "password", "checkbox", "radio", "button", "submit", "reset", "file"].includes(type)) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }
    return true;
  }

  function findCustomerMessage() {
    for (let i = 0; i < 3; i++) {
      const area = document.querySelector(ADMETA_SELECTORS.customerMessage[i]);
      if (area?.value && area.value.trim()) return area.value.trim();
    }

    const allTextareas = [...document.querySelectorAll("textarea")];
    for (const ta of allTextareas) {
      const val = (ta.value || ta.textContent || "").trim();
      if (!val || val.length < 20) continue;
      if (
        /เลขที่(?:จัด)?สเป[กค]|รหัส(?:จัด)?สเป[กค]|SB-\d{4}-\d+/i.test(val) ||
        (/(?:CPU|Mainboard|VGA|RAM|SSD|PSU|Case|ซีพียู|เมนบอร์ด|การ์ดจอ)/i.test(val) && /(?:รวม|สุทธิ|ราคา|฿|\.-)/i.test(val))
      ) {
        return val;
      }
    }

    const copyContainers = [
      ...document.querySelectorAll('[title*="ก๊อบปี้ข้อความ"], [title*="คัดลอกข้อความ"], pre, code, [class*="message-preview"], [class*="customer-message"], [class*="quote-text"]')
    ];
    for (const el of copyContainers) {
      const val = (el.value || el.innerText || el.textContent || "").trim();
      if (val && val.length >= 25 && /เลขที่(?:จัด)?สเป[กค]|SB-\d{4}-\d+|(?:CPU.*Mainboard)/is.test(val)) {
        return val;
      }
    }

    return "";
  }

  function findMainBuilderSearchInput() {
    const isExcludedBuilderInput = (input) => {
      const ph = `${input.placeholder || ""} ${input.getAttribute("aria-label") || ""} ${input.name || ""}`;
      return /พัดลม|เมาส์|หูฟัง|อุปกรณ์เสริม|สต็อก|เลขที่สเป|โทเค็นแชร์|ชื่อลูกค้า|รหัสผ่าน|password/i.test(ph);
    };

    // 1. Check primary declared selectors
    for (const selector of ADMETA_SELECTORS.mainSearch) {
      const match = [...document.querySelectorAll(selector)].find((el) => isVisibleInput(el) && !isExcludedBuilderInput(el));
      if (match) return match;
    }

    // 2. Scan all visible inputs for keywords from the placeholder: "ชื่อเซ็ต", "DIY", "งบประมาณ", "30000", "SKU", "สเปก", "ค้นหา"
    const allInputs = [...document.querySelectorAll("input")].filter((el) => isVisibleInput(el) && !isExcludedBuilderInput(el));
    const matched = allInputs.find((input) => {
      const text = `${input.placeholder || ""} ${input.getAttribute("aria-label") || ""} ${input.title || ""}`.toLowerCase();
      return text.includes("ชื่อเซ็ต") ||
        text.includes("diy") ||
        text.includes("งบประมาณ") ||
        text.includes("30000") ||
        text.includes("sku") ||
        text.includes("เซ็ต") ||
        text.includes("สเปก") ||
        text.includes("สเปค") ||
        text.includes("ค้นหา");
    });
    if (matched) return matched;

    // 3. Fallback: First visible text/search input on the page excluding accessories & history modal input
    return allInputs[0] || null;
  }

  function findHistoryButton() {
    const candidates = [...document.querySelectorAll("button, [role='button'], a")].filter((el) => {
      if (!el || el.disabled) return false;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
      const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      const title = `${el.getAttribute("title") || ""} ${el.getAttribute("aria-label") || ""}`;
      return text === "ประวัติ" || /^ประวัติ(?:\s|$|การจัด)/.test(text) || /ประวัติการจัดสเป|history/i.test(title);
    });
    return candidates[0] || null;
  }

  function findHistorySearchInput() {
    const selectors = [
      'input[placeholder*="เลขที่สเป"]',
      'input[placeholder*="รหัสสเป"]',
      'input[placeholder*="SB-" i]',
      'input[placeholder*="โทเค็นแชร์"]',
      'input[placeholder*="ชื่อลูกค้า"]'
    ];
    for (const sel of selectors) {
      const match = [...document.querySelectorAll(sel)].find(isVisibleInput);
      if (match) return match;
    }
    const modals = [...document.querySelectorAll(".modal, [role='dialog'], [class*='modal'], [class*='drawer'], div")]
      .filter((el) => {
        if (!el || el.children.length === 0) return false;
        const style = window.getComputedStyle(el);
        return style.display !== "none" && style.visibility !== "hidden" &&
          /ประวัติการจัดสเป|ประวัติสเป|รายการประวัติ/i.test(el.innerText || "");
      });
    for (const modal of modals) {
      const inp = [...modal.querySelectorAll("input")].find(isVisibleInput);
      if (inp) return inp;
    }
    return null;
  }

  function findHistorySearchSubmitButton(historyInput) {
    let container = historyInput?.parentElement;
    while (container && container !== document.body) {
      const buttons = [...container.querySelectorAll("button, [role='button']")].filter((btn) => {
        if (!btn || btn.disabled) return false;
        const style = window.getComputedStyle(btn);
        if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
        const text = (btn.innerText || btn.textContent || "").replace(/\s+/g, " ").trim();
        return /^(?:ค้นหา|ตกลง|กรอง|search)$/i.test(text);
      });
      if (buttons.length > 0) return buttons[0];
      container = container.parentElement;
    }
    return null;
  }

  function findHistoryLoadButton(specCode) {
    const upperCode = specCode.trim().toUpperCase();
    const rowSelectors = "tr, [class*='row'], [class*='item'], .card, .list-group-item, li, div";
    const rows = [...document.querySelectorAll(rowSelectors)].filter((row) => {
      if (!row || row.children.length === 0) return false;
      const style = window.getComputedStyle(row);
      if (style.display === "none" || style.visibility === "hidden") return false;
      const r = row.getBoundingClientRect();
      if (r.height < 24 || r.height > 260) return false;
      return (row.innerText || "").toUpperCase().includes(upperCode);
    });
    for (const row of rows) {
      const loadBtn = [...row.querySelectorAll("button, [role='button'], a")].find((btn) => {
        if (!btn || btn.disabled) return false;
        const style = window.getComputedStyle(btn);
        if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
        const text = (btn.innerText || btn.textContent || "").replace(/\s+/g, " ").trim();
        return /^(?:โหลด|เลือก|ใช้สเป[กค]นี้|เปิด|load|select)/i.test(text) || /โหลด|เลือกสเป/i.test(text);
      });
      if (loadBtn) return loadBtn;
    }
    return null;
  }

  function findSearchInput() {
    return findMainBuilderSearchInput();
  }

  function findPromoSearchInput() {
    return findMainBuilderSearchInput();
  }

  function getSmallestPromoCardForButton(btn) {
    let curr = btn?.parentElement;
    let bestCard = curr;
    while (curr && curr !== document.body) {
      const selectBtns = [...curr.querySelectorAll("button, [role='button'], a")].filter((el) =>
        /เลือกเซ็ตนี้|เลือกเซ็ต/i.test((el.innerText || el.textContent || "").trim())
      );
      if (selectBtns.length > 1) {
        break;
      }
      bestCard = curr;
      const r = curr.getBoundingClientRect();
      if (r.width >= 180 && r.height >= 120) {
        break;
      }
      curr = curr.parentElement;
    }
    return bestCard;
  }

  function findPromoSetCardOrButton(searchTerm) {
    const term = searchTerm.trim().toLowerCase();
    const setCode = term.split(/\s+/)[0];
    const normTerm = term.replace(/[\s-_]+/g, "");

    const matchesTargetTerm = (rawText) => {
      const text = (rawText || "").toLowerCase();
      const normText = text.replace(/[\s-_]+/g, "");
      return text.includes(term) ||
        (setCode && setCode.length >= 4 && text.includes(setCode)) ||
        (normTerm.length >= 4 && normText.includes(normTerm));
    };

    // 1. Check all "+ เลือกเซ็ตนี้" / "เลือกเซ็ต" buttons and inspect their individual card
    const selectButtons = [...document.querySelectorAll("button, [role='button'], a")].filter((btn) => {
      if (!btn || btn.disabled) return false;
      const style = window.getComputedStyle(btn);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
      const t = (btn.innerText || btn.textContent || "").replace(/\s+/g, " ").trim();
      return /เลือกเซ็ตนี้|เลือกเซ็ต/i.test(t);
    });

    for (const btn of selectButtons) {
      const card = getSmallestPromoCardForButton(btn);
      if (card && matchesTargetTerm(card.innerText || "")) {
        return btn;
      }
    }

    // 2. Look for leaf-level cards/containers containing the promo set code/title
    const containers = [
      ...document.querySelectorAll(".card, [class*='card'], [class*='promo'], [class*='set'], .list-group-item, [role='listitem']")
    ].filter((el) => {
      if (!el || el.children.length === 0) return false;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
      const r = el.getBoundingClientRect();
      return r.width > 80 && r.width < 600 && r.height > 60 && r.height < 550;
    });

    for (const container of containers) {
      if (matchesTargetTerm(container.innerText || "")) {
        const buttons = [...container.querySelectorAll("button, [role='button'], a")]
          .filter((btn) => {
            const style = window.getComputedStyle(btn);
            return style.display !== "none" && style.visibility !== "hidden" && !btn.disabled;
          });
        const selectBtn = buttons.find((btn) => /(?:เลือกเซ็ตนี้|เลือกเซ็ต|เลือกสเป[กค](?:นี้)?)/i.test(btn.innerText || btn.textContent || ""));
        if (selectBtn) return selectBtn;

        const titleTargets = [...container.querySelectorAll(
          "a[href], [role='link'], [class*='title'], [class*='name'], h1, h2, h3, h4, h5, h6"
        )].filter((el) => {
          const style = window.getComputedStyle(el);
          const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
          const href = el.getAttribute("href") || "";
          return style.display !== "none" && style.visibility !== "hidden" &&
            matchesTargetTerm(text) &&
            !/^(?:javascript:|#)/i.test(href) &&
            !/\.(?:png|jpe?g|gif|webp|avif|bmp|svg)(?:[?#]|$)/i.test(href);
        });
        if (titleTargets.length) {
          titleTargets.sort((a, b) =>
            (a.innerText || a.textContent || "").length - (b.innerText || b.textContent || "").length
          );
          return titleTargets[0];
        }

        const textTargets = [...container.querySelectorAll("span, p, div")]
          .filter((el) => {
            const style = window.getComputedStyle(el);
            const text = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
            return style.display !== "none" && style.visibility !== "hidden" &&
              matchesTargetTerm(text) &&
              !el.closest("button, [role='button']");
          });
        if (textTargets.length) {
          textTargets.sort((a, b) =>
            (a.innerText || a.textContent || "").length - (b.innerText || b.textContent || "").length
          );
          return textTargets[0];
        }
      }
    }

    // 3. Direct search in all buttons and clickable elements
    const allButtons = [...document.querySelectorAll("button, [role='button'], a, .list-group-item-action")]
      .filter((el) => {
        if (!el || el.disabled) return false;
        const style = window.getComputedStyle(el);
        return style.display !== "none" && style.visibility !== "hidden";
      });

    for (const btn of allButtons) {
      const text = (btn.innerText || btn.textContent || "").toLowerCase();
      if (matchesTargetTerm(text) && /(?:เลือกเซ็ต|เลือกสเป[กค]|เปิดสเป[กค]|ดูรายละเอียด)/i.test(text)) {
        return btn;
      }
    }

    return null;
  }

  function isLoginPage() {
    return /\/(?:login|signin|sign-in|auth)(?:\/|$)/i.test(location.pathname) ||
      [...document.querySelectorAll(ADMETA_SELECTORS.loginPassword)]
        .some((input) => input.getClientRects().length > 0 || isVisibleInput(input));
  }

  function findResetButton() {
    const primary = document.querySelector(ADMETA_SELECTORS.resetButton);
    if (primary && !primary.id?.startsWith("ihc-")) return primary;
    const buttons = [...document.querySelectorAll("button, [role='button'], a")];
    return buttons.find((btn) => {
      if (!btn || btn.disabled || btn.id?.startsWith("ihc-")) return false;
      const style = window.getComputedStyle(btn);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
      const text = (btn.innerText || btn.textContent || "").replace(/\s+/g, " ").trim();
      return /^(?:↺\s*)?(?:รีเซ็ต|ล้างสเป[กค]|ล้างข้อมูล|เริ่มใหม่|เปลี่ยนสเป[กค]|เลือกสเป[กค]ใหม่|reset|clear)$/i.test(text);
    }) || null;
  }

  function findCalculateButton() {
    const primary = document.querySelector(ADMETA_SELECTORS.calculateButton);
    if (primary && !primary.disabled && !primary.id?.startsWith("ihc-")) return primary;
    const buttons = [...document.querySelectorAll("button, [role='button'], a")];
    return buttons.find((btn) => {
      if (!btn || btn.disabled || btn.id?.startsWith("ihc-")) return false;
      const style = window.getComputedStyle(btn);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
      const text = (btn.innerText || btn.textContent || "").replace(/\s+/g, " ").trim();
      if (/คำนวณราคาแพลตฟอร์ม|คำนวณเปลี่ยนสินค้า/.test(text)) return false;
      return /(?:คำนวณบิล|คำนวณสเป[กค]|คำนวณราคา|สร้างข้อความ|สรุปสเป[กค]|คำนวณและสร้าง|บันทึกและคำนวณ|^คำนวณ$)/i.test(text);
    }) || primary || null;
  }

  function findPasteDIYClipboardButton() {
    const buttons = [...document.querySelectorAll("button, [role='button'], a")];
    return buttons.find((btn) => {
      if (!btn || btn.disabled) return false;
      const style = window.getComputedStyle(btn);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
      const text = (btn.innerText || btn.textContent || "").replace(/\s+/g, " ").trim();
      return /วางลิงก์\s*DIY/i.test(text);
    }) || null;
  }

  function getNetTotalAmount() {
    const text = document.body?.innerText || "";
    const match = text.match(/ยอดสุทธิชำระ\s*:?\s*[\n\r\t ]*[฿B]?\s*([\d,]+)/i);
    if (!match) return 0;
    return parseInt(match[1].replace(/,/g, ""), 10) || 0;
  }

  function hasLoadedSpecParts() {
    if ([...document.querySelectorAll(ADMETA_SELECTORS.diyParts)].length > 0) return true;
    const changeBtns = [...document.querySelectorAll("button, [role='button']")].filter((b) => {
      if (!b || b.disabled) return false;
      const style = window.getComputedStyle(b);
      if (style.display === "none" || style.visibility === "hidden") return false;
      const t = (b.innerText || b.textContent || "").replace(/\s+/g, " ").trim();
      return /^(?:เปลี่ยน|ทดแทน|คืนค่า)$/i.test(t);
    });
    if (changeBtns.length >= 1) return true;
    if (getNetTotalAmount() > 0) return true;
    const text = document.body?.innerText || "";
    if (/ราคาสเป[กค]ตั้งต้น|รายการชิ้นส่วนคอมพิวเตอร์|ปรับแต่งและอัปเกรดชิ้นส่วน|2\s*ปรับแต่งและอัปเกรด/i.test(text)) {
      return true;
    }
    if (/โควตาสล็อตบนบอร์ด/i.test(text) && !/ยังไม่ได้เลือกเมนบอร์ด/i.test(text)) {
      return true;
    }
    return false;
  }

  function hasSelectedSpec() {
    return !isCleanSpecBuilderRoot() || hasLoadedSpecParts();
  }

  async function resetBuilder() {
    if (!hasSelectedSpec()) {
      return true;
    }

    let resetButton;
    try {
      resetButton = await waitFor(
        findResetButton,
        3000,
        ""
      );
    } catch {
      resetButton = null;
    }

    if (!resetButton) {
      return false;
    }

    resetButton.click();
    setTimeout(() => {
      const confirmBtn = [...document.querySelectorAll(".swal2-confirm, .modal button, [role='dialog'] button")]
        .find((btn) => /(?:ยืนยัน|ตกลง|ใช่|รีเซ็ต|ok|confirm)/i.test(btn.innerText || btn.textContent || ""));
      if (confirmBtn) confirmBtn.click();
    }, 300);

    await waitFor(
      () => isCleanSpecBuilderRoot() &&
        Boolean(findMainBuilderSearchInput()) &&
        !hasLoadedSpecParts(),
      10000,
      "กดรีเซ็ตแล้วแต่ AdMeta ยังล้างสเป็คเดิมไม่เสร็จ"
    );
    return true;
  }

  function setReactInputValue(input, value, options = {}) {
    if (!input) return;
    const { pressEnter = true, isPaste = false } = options;
    const strVal = String(value ?? "");
    const proto = input.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const valueSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set ||
      function (v) { this.value = v; };

    try {
      input.focus();
      if (typeof input.select === "function") {
        input.select();
      }
      if (strVal === "") {
        document.execCommand("delete", false, null);
      } else {
        document.execCommand("insertText", false, strVal);
      }
    } catch {}

    if (input.value !== strVal) {
      valueSetter.call(input, "");
      input.dispatchEvent(new InputEvent("input", { bubbles: true, cancelable: true, inputType: "deleteContentBackward", data: null }));
      valueSetter.call(input, strVal);
      if (isPaste) {
        try {
          const dt = new DataTransfer();
          dt.setData("text/plain", strVal);
          input.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
        } catch {}
      }
      input.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        cancelable: true,
        inputType: isPaste ? "insertFromPaste" : "insertText",
        data: strVal
      }));
    } else if (isPaste) {
      try {
        const dt = new DataTransfer();
        dt.setData("text/plain", strVal);
        input.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
      } catch {}
    }

    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "End", code: "End" }));
    if (pressEnter) {
      input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter", code: "Enter", keyCode: 13, which: 13 }));
      input.dispatchEvent(new KeyboardEvent("keypress", { bubbles: true, cancelable: true, key: "Enter", code: "Enter", keyCode: 13, which: 13 }));
      input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, cancelable: true, key: "Enter", code: "Enter", keyCode: 13, which: 13 }));
    }
  }

  function triggerBuilderSearchSubmitIfPresent(input) {
    if (!input) return;
    let container = input.parentElement;
    for (let depth = 0; depth < 3 && container && container !== document.body; depth++) {
      const btns = [...container.querySelectorAll("button, [role='button']")].filter((btn) => {
        if (!btn || btn.disabled || btn.id?.startsWith("ihc-")) return false;
        const style = window.getComputedStyle(btn);
        if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
        const text = (btn.innerText || btn.textContent || "").replace(/\s+/g, " ").trim();
        if (/ประวัติ|รีเซ็ต|ล้าง|คำนวณ|วางลิงก์/.test(text)) return false;
        return /^(?:ค้นหา|ดึงข้อมูล|ดึงสเป[กค]|ตกลง|โหลด|นำเข้า|search)$/i.test(text);
      });
      if (btns.length === 1) {
        try { btns[0].click(); } catch {}
        return;
      }
      container = container.parentElement;
    }
  }

  async function calculateDIYMessage(diyUrl) {
    if (isLoginPage()) throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองคำนวณสเป็คอีกครั้ง");
    if (!isSpecBuilderPage()) {
      throw new Error("กรุณาเปิดหน้า Spec Builder V2 ก่อน");
    }
    if (typeof diyUrl !== "string") throw new Error("ไม่พบลิงก์ DIY");

    const parsedUrl = new URL(diyUrl);
    if (parsedUrl.protocol !== "https:" || !/^(?:www\.)?ihavecpu\.com$/i.test(parsedUrl.hostname) ||
        !/^\/diy\/share\/[^/]+\/?$/.test(parsedUrl.pathname)) {
      throw new Error("ลิงก์ DIY ไม่ถูกต้อง");
    }
    parsedUrl.hostname = "ihavecpu.com";

    const hadExistingSet = hasSelectedSpec();
    if (hadExistingSet && !(await resetBuilder())) {
      throw new Error("พบสเป็คค้างอยู่ใน AdMeta แต่ไม่พบปุ่มรีเซ็ต");
    }

    const searchInput = await waitFor(() => {
      if (isLoginPage()) {
        throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองคำนวณสเป็คอีกครั้ง");
      }
      return findSearchInput();
    }, 20000, "ไม่พบช่องค้นหาลิงก์ DIY ใน AdMeta กรุณาเปิดหน้า Spec Builder V2");

    setReactInputValue(searchInput, parsedUrl.href, { pressEnter: true, isPaste: true });
    triggerBuilderSearchSubmitIfPresent(searchInput);
    const inputStartedAt = Date.now();
    let retriedPasteBtn = false;
    let retriedInput = false;

    const readyCalcButton = await waitFor(() => {
      if (isLoginPage()) {
        throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองคำนวณสเป็คอีกครั้ง");
      }
      const calculateButton = findCalculateButton();
      const hasParts = hasLoadedSpecParts();
      const isReady = calculateButton && !calculateButton.disabled && hasParts;
      if (isReady) {
        return calculateButton;
      }
      if (!retriedPasteBtn && Date.now() - inputStartedAt >= 2000 && !hasLoadedSpecParts()) {
        retriedPasteBtn = true;
        const pasteBtn = findPasteDIYClipboardButton();
        if (pasteBtn) {
          copyText(parsedUrl.href).then(() => {
            try { pasteBtn.click(); } catch {}
          }).catch(() => {});
        }
      }
      if (!retriedInput && Date.now() - inputStartedAt >= 4000 && !hasLoadedSpecParts()) {
        const currentInput = findSearchInput();
        if (currentInput) {
          retriedInput = true;
          setReactInputValue(currentInput, parsedUrl.href, { pressEnter: true, isPaste: true });
          triggerBuilderSearchSubmitIfPresent(currentInput);
        }
      }
      return null;
    }, 25000, "AdMeta ไม่โหลดสเป็คจากลิงก์ DIY ภายในเวลาที่กำหนด");

    readyCalcButton.click();

    const message = await waitFor(
      findCustomerMessage,
      30000,
      "คำนวณแล้วแต่ไม่พบข้อความสำเร็จรูปสำหรับส่งลูกค้าใน AdMeta"
    );
    let resetError = "";
    let needsUrlReset = false;
    try {
      const didReset = await resetBuilder();
      if (!didReset && hasSelectedSpec()) {
        needsUrlReset = true;
      }
    } catch {
      needsUrlReset = true;
    }

    return {
      ok: true,
      text: message,
      specNumber: message.match(/(?:เลขที่(?:จัด)?สเป[กค]|รหัส(?:จัด)?สเป[กค])\s*:\s*([^\s]+)/i)?.[1] ||
                  message.match(/\b(SB-\d{4}-\d+)\b/i)?.[1] || "",
      resetError,
      needsUrlReset
    };
  }

  async function openPromoSetForUpgrade(searchTerm) {
    if (isLoginPage()) throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองเปิดเซ็ตโปรอีกครั้ง");
    if (!isSpecBuilderPage()) {
      throw new Error("กรุณาเปิดหน้า Spec Builder V2 ก่อน");
    }
    if (typeof searchTerm !== "string" || !searchTerm.trim() || searchTerm.length > 160) {
      throw new Error("ไม่พบรหัสเซ็ตโปรสำหรับค้นหาใน AdMeta");
    }

    const hadExistingSet = hasSelectedSpec();
    if (hadExistingSet && !(await resetBuilder())) {
      throw new Error("พบสเป็คค้างอยู่ใน AdMeta แต่ไม่พบปุ่มรีเซ็ต");
    }

    const searchInput = await waitFor(() => {
      if (isLoginPage()) {
        throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองเปิดเซ็ตโปรอีกครั้ง");
      }
      return findPromoSearchInput();
    }, 20000, "ไม่พบช่องค้นหาเซ็ตโปรใน AdMeta กรุณาเปิดหน้า Spec Builder V2");

    const cleanTerm = searchTerm.trim();
    setReactInputValue(searchInput, cleanTerm, { pressEnter: false });
    triggerBuilderSearchSubmitIfPresent(searchInput);
    const searchStartedAt = Date.now();
    let retriedSearch = false;

    const setResult = await waitFor(() => {
      if (isLoginPage()) {
        throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองเปิดเซ็ตโปรอีกครั้ง");
      }
      const match = findPromoSetCardOrButton(cleanTerm);
      if (match) return match;
      if (!retriedSearch && Date.now() - searchStartedAt >= 2500) {
        const currentInput = findPromoSearchInput();
        if (currentInput) {
          retriedSearch = true;
          setReactInputValue(currentInput, cleanTerm, { pressEnter: true });
          triggerBuilderSearchSubmitIfPresent(currentInput);
        }
      }
      return null;
    }, 20000, `ไม่พบรายการเซ็ตโปรที่ตรงกับรหัส "${cleanTerm}" ใน AdMeta`);
    setResult.click();

    const selectedSet = await waitFor(() => {
      const text = document.body.innerText || "";
      const isLoaded = hasLoadedSpecParts();
      if (isLoaded) {
        return text.match(/(?:สเป[กค]คอมพิวเตอร์ตั้งต้น|รายการสเป[กค]คอมพิวเตอร์ตั้งต้น)\s*([\s\S]*?)(?:\n2\n|ปรับแต่งและอัปเกรด)/)?.[1]?.trim() || searchTerm.trim();
      }
      return null;
    }, 20000, "AdMeta ยังโหลดรายการเซ็ตโปรไม่เสร็จ");

    return { ok: true, setName: selectedSet };
  }

  const SB_HISTORY_CODE_REGEX = /^SB-\d{4}-\d{3,8}$/i;

  async function loadSpecFromHistory(specCode) {
    const code = specCode.trim().toUpperCase();

    if (!findHistorySearchInput()) {
      const historyBtn = await waitFor(() => {
        if (isLoginPage()) {
          throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองค้นหาสเป็คอีกครั้ง");
        }
        return findHistoryButton();
      }, 15000, "ไม่พบปุ่ม 'ประวัติ' บนหน้า AdMeta Spec Builder V2");
      historyBtn.click();
    }

    const historyInput = await waitFor(
      findHistorySearchInput,
      10000,
      "เปิดหน้าต่างประวัติการจัดสเปกแล้วแต่ไม่พบช่องค้นหาเลขที่สเปก"
    );

    setReactInputValue(historyInput, code, { pressEnter: true });
    const submitBtn = findHistorySearchSubmitButton(historyInput);
    if (submitBtn) {
      setTimeout(() => submitBtn.click(), 80);
    }

    const searchStartedAt = Date.now();
    let retriedHistorySearch = false;

    const loadBtn = await waitFor(() => {
      const foundBtn = findHistoryLoadButton(code);
      if (foundBtn) return foundBtn;
      if (!retriedHistorySearch && Date.now() - searchStartedAt >= 2500) {
        const currentInput = findHistorySearchInput();
        if (currentInput) {
          retriedHistorySearch = true;
          setReactInputValue(currentInput, code, { pressEnter: true });
          const btn = findHistorySearchSubmitButton(currentInput);
          if (btn) btn.click();
        }
      }
      return null;
    }, 15000, `ไม่พบเลขที่สเปก "${code}" ในประวัติการจัดสเปก`);

    loadBtn.click();

    setTimeout(() => {
      const confirmBtn = [...document.querySelectorAll(".swal2-confirm, .modal button, [role='dialog'] button")]
        .find((btn) => /(?:ยืนยัน|ตกลง|ใช่|โหลด|ok|confirm)/i.test(btn.innerText || btn.textContent || ""));
      if (confirmBtn && confirmBtn !== loadBtn) confirmBtn.click();
    }, 300);

    return { ok: true, searchTerm: code, loadedFromHistory: true };
  }

  async function searchSpecInBuilder(searchTerm) {
    if (isLoginPage()) throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองค้นหาสเป็คอีกครั้ง");
    if (!isSpecBuilderPage()) {
      throw new Error("กรุณาเปิดหน้า Spec Builder V2 ก่อน");
    }
    if (typeof searchTerm !== "string" || !searchTerm.trim() || searchTerm.length > 300) {
      throw new Error("ไม่พบคำค้นหาสำหรับค้นหาใน AdMeta");
    }

    const cleanTerm = searchTerm.trim();
    if (SB_HISTORY_CODE_REGEX.test(cleanTerm)) {
      return await loadSpecFromHistory(cleanTerm);
    }

    const hadExistingSet = hasSelectedSpec();
    if (hadExistingSet && !(await resetBuilder())) {
      throw new Error("พบสเป็คค้างอยู่ใน AdMeta แต่ไม่พบปุ่มรีเซ็ต");
    }

    const searchInput = await waitFor(() => {
      if (isLoginPage()) {
        throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองค้นหาสเป็คอีกครั้ง");
      }
      return findMainBuilderSearchInput();
    }, 20000, "ไม่พบช่องค้นหาสเป็คใน AdMeta กรุณาเปิดหน้า Spec Builder V2");

    try {
      searchInput.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch {}
    setReactInputValue(searchInput, cleanTerm, { pressEnter: false });
    triggerBuilderSearchSubmitIfPresent(searchInput);

    return { ok: true, searchTerm: cleanTerm };
  }

  function findPlatformButton(labelRegex) {
    const buttons = [...document.querySelectorAll("button, [role='button'], a")].filter((btn) => {
      if (!btn || btn.disabled) return false;
      const style = window.getComputedStyle(btn);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
      const text = (btn.innerText || btn.textContent || "").replace(/\s+/g, " ").trim();
      return labelRegex.test(text);
    });
    return buttons[0] || null;
  }

  function isPlatformSearchRowInput(el) {
    if (!isVisibleInput(el)) return false;
    const ph = (el.placeholder || "").toLowerCase();
    if (/ลิงก์\s*diy|วางลิงก์|ihavecpu\.com/i.test(ph)) return false;
    if (/พิมพ์ค้นหา|ค้นหาชื่อสินค้า|ชื่อสินค้า|ค้นหา/i.test(ph)) return true;
    const rect = el.getBoundingClientRect();
    return rect.width >= 180;
  }

  function rowHasPcSetBadge(inp) {
    let curr = inp?.parentElement;
    for (let depth = 0; depth < 3 && curr; depth++) {
      const rect = curr.getBoundingClientRect();
      if (rect.height > 100) break;
      if ((curr.innerText || "").toUpperCase().includes("PC SET")) {
        return true;
      }
      curr = curr.parentElement;
    }
    return false;
  }

  function findPlatformSearchRowInputs() {
    return [...document.querySelectorAll("input")].filter(isPlatformSearchRowInput);
  }

  function findPlatformDeleteButtons() {
    const rowInputs = findPlatformSearchRowInputs();
    const deleteTargets = [];
    const seen = new Set();

    for (const inp of rowInputs) {
      const inpRect = inp.getBoundingClientRect();
      let rowEl = inp.closest("tr");
      if (!rowEl) {
        let curr = inp.parentElement;
        while (curr && curr !== document.body) {
          const r = curr.getBoundingClientRect();
          if (r.height > 115) break;
          if (r.width > inpRect.width + 150) rowEl = curr;
          curr = curr.parentElement;
        }
      }
      const scope = rowEl || document.body;
      const candidates = [...scope.querySelectorAll("button, [role='button'], a, i[class*='trash' i], i[class*='delete' i], svg")]
        .filter((el) => {
          if (!el || el.disabled) return false;
          if (el.id === "ihc-platform-reset-header-btn" || el.id === "ihc-platform-reset-row-btn") return false;
          const style = window.getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || r.width > 90 || r.height > 60) return false;
          return r.left > inpRect.right + 40 && Math.abs((r.top + r.height / 2) - (inpRect.top + inpRect.height / 2)) < 40;
        });
      if (candidates.length > 0) {
        candidates.sort((a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left);
        const rawTarget = candidates[0];
        const clickable = rawTarget.closest("button, [role='button'], a") || rawTarget;
        if (!seen.has(clickable)) {
          seen.add(clickable);
          deleteTargets.push(clickable);
        }
      }
    }

    if (deleteTargets.length === 0) {
      const trashEls = [...document.querySelectorAll("button, [role='button'], i[class*='trash' i], svg[class*='trash' i]")]
        .filter((el) => {
          if (!el || el.id === "ihc-platform-reset-header-btn" || el.id === "ihc-platform-reset-row-btn") return false;
          const style = window.getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden") return false;
          const cls = `${el.className || ""} ${el.getAttribute("title") || ""} ${el.getAttribute("aria-label") || ""}`;
          return /trash|delete|remove|ลบรายการ|ลบสินค้า/i.test(cls);
        });
      for (const el of trashEls) {
        const clickable = el.closest("button, [role='button'], a") || el;
        if (!seen.has(clickable)) {
          seen.add(clickable);
          deleteTargets.push(clickable);
        }
      }
    }

    return deleteTargets;
  }

  async function clearPlatformCalculatorItems() {
    const initialInputs = findPlatformSearchRowInputs();
    const hadItems = initialInputs.length > 0;

    for (let pass = 0; pass < 4; pass++) {
      const delBtns = findPlatformDeleteButtons();
      if (delBtns.length === 0) break;
      for (const btn of [...delBtns].reverse()) {
        try {
          btn.click();
        } catch {}
      }
      await new Promise((r) => setTimeout(r, 70));
    }

    const remainingInputs = findPlatformSearchRowInputs();
    const hasFilledInputs = remainingInputs.some((inp) => (inp.value || "").trim().length > 0);
    if (!hasFilledInputs && remainingInputs.length === 1) {
      setPlatformInputValue(remainingInputs[0], "", false);
    }
    const cleared = !hasFilledInputs && remainingInputs.length <= 1;
    return { cleared, hadItems };
  }

  function ensurePlatformCalculatorResetButton() {
    if (!isPlatformCalculatorPage()) {
      document.getElementById("ihc-platform-reset-header-btn")?.remove();
      document.getElementById("ihc-platform-reset-row-btn")?.remove();
      return;
    }

    const handleResetClick = async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const res = await clearPlatformCalculatorItems();
      if (res.hadItems && res.cleared) {
        showStatus("รีเซ็ตรายการคำนวณทั้งหมดเรียบร้อยแล้ว", false);
      } else {
        showStatus("กำลังรีเซ็ตหน้าคำนวณราคาแพลตฟอร์มใหม่...", false);
        location.reload();
      }
    };

    const feeBtn = findPlatformButton(/ตั้งค่าค่าธรรมเนียม/);
    if (feeBtn && feeBtn.parentElement && !document.getElementById("ihc-platform-reset-header-btn")) {
      const headerResetBtn = document.createElement("button");
      headerResetBtn.id = "ihc-platform-reset-header-btn";
      headerResetBtn.type = "button";
      headerResetBtn.textContent = "🔄 รีเซ็ตรายการใหม่";
      Object.assign(headerResetBtn.style, {
        marginRight: "8px",
        padding: "7px 14px",
        borderRadius: "8px",
        border: "1px solid #dc2626",
        background: "#fef2f2",
        color: "#dc2626",
        font: "700 13px Arial,Tahoma,sans-serif",
        cursor: "pointer",
        display: "inline-flex",
        alignItems: "center",
        gap: "5px"
      });
      headerResetBtn.addEventListener("click", handleResetClick);
      feeBtn.parentElement.insertBefore(headerResetBtn, feeBtn);
    }

    const comsetBtn = findPlatformButton(/เพิ่มคอมเซ็ต/);
    const hasRows = findPlatformSearchRowInputs().length > 0;
    const existingRowBtn = document.getElementById("ihc-platform-reset-row-btn");
    if (comsetBtn && comsetBtn.parentElement && hasRows) {
      if (!existingRowBtn) {
        const rowResetBtn = document.createElement("button");
        rowResetBtn.id = "ihc-platform-reset-row-btn";
        rowResetBtn.type = "button";
        rowResetBtn.textContent = "🔄 รีเซ็ตรายการใหม่";
        Object.assign(rowResetBtn.style, {
          marginLeft: "6px",
          padding: "8px 14px",
          borderRadius: "8px",
          border: "1px solid #dc2626",
          background: "#fff",
          color: "#dc2626",
          font: "700 13px Arial,Tahoma,sans-serif",
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
          gap: "5px"
        });
        rowResetBtn.addEventListener("click", handleResetClick);
        comsetBtn.parentElement.appendChild(rowResetBtn);
      }
    } else if (existingRowBtn && !hasRows) {
      existingRowBtn.remove();
    }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.pointerEvents = "none";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    if (!ok) throw new Error("คัดลอกข้อความไม่สำเร็จ");
    return true;
  }

  function extractPriceDigits(priceStr) {
    if (!priceStr) return "";
    const clean = String(priceStr).replace(/[^\d.,]/g, "").replace(/\.00$/, "").trim();
    return clean;
  }

  function isSubSpecDetail(text) {
    const t = String(text || "").trim();
    if (!t) return false;
    if (/^[+＋]/.test(t)) return false;
    return /^(?:CPU|Mainboard|Graphic\s*card|VGA|Memory|RAM|Storage|SSD|M\.2|Power\s*Supply|PSU|Case|Cooler|Liquid\s*Cooling|Cooling|Fan|ซีพียู|เมนบอร์ด|การ์ดจอ|แรม|เอสเอสดี|พาวเวอร์|เคส)\s*:/i.test(t);
  }

  function cleanProductTitleLine(text) {
    let t = String(text || "").trim();
    const lines = t.split("\n").map((l) => l.trim()).filter(Boolean);
    let chosen = "";
    for (const line of lines) {
      const clean = line.replace(/^\[?\s*PC\s*SET\s*\]?\s*/i, "").trim();
      if (!clean) continue;
      if (isSubSpecDetail(clean)) continue;
      chosen = clean;
      break;
    }
    return chosen || (lines[0] ? lines[0].replace(/^\[?\s*PC\s*SET\s*\]?\s*/i, "").trim() : "");
  }

  function buildPlatformCopyText(platformName, baseTitle, additionalItems, netPriceStr) {
    const cleanPrice = extractPriceDigits(netPriceStr);
    const formattedPrice = cleanPrice ? `= ${cleanPrice}.-` : "";

    const lines = [];
    const cleanBase = cleanProductTitleLine(baseTitle);
    if (cleanBase) {
      lines.push(`${platformName} | ${cleanBase}`);
    } else {
      lines.push(platformName);
    }

    const validAdditionals = (additionalItems || [])
      .map((item) => cleanProductTitleLine(item))
      .filter((item) => item.length > 0 && !isSubSpecDetail(item));

    if (validAdditionals.length > 0) {
      lines.push("");
      validAdditionals.forEach((item) => lines.push(item));
    }

    if (formattedPrice) {
      lines.push("");
      lines.push(formattedPrice);
    }

    return lines.join("\n");
  }

  function extractPlatformCalculatorItems() {
    const netPrices = findPlatformNetPrices();
    const summaryTable = netPrices?.netRow ? netPrices.netRow.closest("table") : null;

    if (summaryTable) {
      const rows = [...summaryTable.querySelectorAll("tbody tr, tr")].filter((r) => {
        const txt = (r.innerText || "").trim();
        return !txt.includes("ราคาลงขายสุทธิ") && !/Shopee|Lazada|TikTok/i.test(txt);
      });

      if (rows.length > 0) {
        let baseTitle = "";
        const additionalItems = [];

        rows.forEach((r, idx) => {
          const firstCell = r.querySelector("td, th");
          if (!firstCell) return;
          const cleanLine = cleanProductTitleLine(firstCell.innerText);
          if (!cleanLine || isSubSpecDetail(cleanLine)) return;

          if (idx === 0 && !baseTitle) {
            baseTitle = cleanLine;
          } else {
            additionalItems.push(cleanLine);
          }
        });

        if (baseTitle) {
          return {
            baseTitle,
            additionalItems: additionalItems.filter((item) => !isSubSpecDetail(item))
          };
        }
      }
    }

    const rowInputs = findPlatformSearchRowInputs();
    if (rowInputs.length > 0) {
      let pcSetTitle = "";
      const additionalItems = [];

      rowInputs.forEach((inp) => {
        const val = cleanProductTitleLine(inp.value);
        if (!val || isSubSpecDetail(val)) return;

        const isComset = rowHasPcSetBadge(inp) || /^\[?\s*PC\s*SET/i.test(inp.value || "");
        if (isComset && !pcSetTitle) {
          pcSetTitle = val;
        } else {
          additionalItems.push(val);
        }
      });

      if (!pcSetTitle && rowInputs[0]) {
        pcSetTitle = cleanProductTitleLine(rowInputs[0].value);
        additionalItems.shift();
      }

      return {
        baseTitle: pcSetTitle,
        additionalItems: additionalItems.filter((item) => !isSubSpecDetail(item))
      };
    }

    return { baseTitle: "", additionalItems: [] };
  }

  function findPlatformNetPrices() {
    const netLabelEl = [...document.querySelectorAll("*")].find((el) => {
      const txt = (el.innerText || "").trim();
      return /^(?:ราคาลงขายสุทธิ|ราคาขายสุทธิ|ราคาสุทธิแพลตฟอร์ม|ราคาตั้งขายสุทธิ)/i.test(txt) && txt.length < 150 && el.children.length <= 2;
    }) || [...document.querySelectorAll("*")].find((el) => {
      const txt = (el.innerText || "").trim();
      return /(?:ราคาลงขายสุทธิ|ราคาขายสุทธิ)/i.test(txt) && txt.length < 150;
    });

    if (!netLabelEl) return null;

    const netRow = netLabelEl.closest("tr, [class*='row'], div");
    if (!netRow) return null;

    let shopeeCell = null;
    let lazadaCell = null;
    let tiktokCell = null;

    const tr = netLabelEl.closest("tr");
    if (tr) {
      const allCells = [...tr.querySelectorAll("td, th")];
      if (allCells.length >= 4) {
        shopeeCell = allCells[allCells.length - 3];
        lazadaCell = allCells[allCells.length - 2];
        tiktokCell = allCells[allCells.length - 1];
      }
    }

    if (!shopeeCell || !lazadaCell || !tiktokCell) {
      const candidatePriceEls = [...netRow.querySelectorAll("*")].filter((el) => {
        if (netLabelEl.contains(el)) return false;
        if (el.children.length > 0) return false;
        const txt = (el.innerText || "").trim();
        if (!/\d{1,3}(?:,\d{3})+/.test(txt)) return false;
        const num = parseFloat(txt.replace(/[^\d.]/g, ""));
        return !isNaN(num) && num > 500;
      });

      if (candidatePriceEls.length >= 3) {
        shopeeCell = candidatePriceEls[0];
        lazadaCell = candidatePriceEls[1];
        tiktokCell = candidatePriceEls[2];
      }
    }

    const shopeePrice = shopeeCell ? extractPriceDigits(shopeeCell.innerText) : "";
    const lazadaPrice = lazadaCell ? extractPriceDigits(lazadaCell.innerText) : "";
    const tiktokPrice = tiktokCell ? extractPriceDigits(tiktokCell.innerText) : "";

    return {
      shopeePrice,
      lazadaPrice,
      tiktokPrice,
      shopeeCell,
      lazadaCell,
      tiktokCell,
      netRow
    };
  }

  function findPlatformHeaders() {
    const candidateHeaders = [...document.querySelectorAll("th, [role='columnheader'], [class*='header'], span, div")].filter((el) => {
      const txt = (el.innerText || "").trim();
      return (/Shopee/i.test(txt) || /Lazada/i.test(txt) || /TikTok/i.test(txt)) && txt.length < 60 && el.children.length <= 3;
    });

    const shopeeHeader = candidateHeaders.find((el) => /Shopee/i.test(el.innerText || ""));
    const lazadaHeader = candidateHeaders.find((el) => /Lazada/i.test(el.innerText || ""));
    const tiktokHeader = candidateHeaders.find((el) => /TikTok/i.test(el.innerText || ""));

    return { shopeeHeader, lazadaHeader, tiktokHeader };
  }

  function attachPlatformClick(el, platformName, getPriceFn) {
    if (!el || el.dataset.ihcCopyAttached === platformName) return;
    el.dataset.ihcCopyAttached = platformName;
    el.style.cursor = "pointer";
    el.setAttribute("title", `📋 คลิกเพื่อก๊อบปี้ข้อความสำหรับ ${platformName}`);
    el.addEventListener("click", async (e) => {
      e.stopPropagation();
      const price = getPriceFn();
      await copyPlatformSpecText(platformName, price, el);
    });
  }

  async function copyPlatformSpecText(platformName, priceStr, triggerEl) {
    try {
      const { baseTitle, additionalItems } = extractPlatformCalculatorItems();
      const textToCopy = buildPlatformCopyText(platformName, baseTitle, additionalItems, priceStr);
      await copyText(textToCopy);
      const cleanPrice = extractPriceDigits(priceStr);
      showStatus(`✓ คัดลอกข้อความสำหรับ ${platformName}${cleanPrice ? ' (' + cleanPrice + '.-)' : ''} เรียบร้อยแล้ว!`, false);

      if (triggerEl) {
        triggerEl.classList.add("ihc-copied-flash");
        setTimeout(() => {
          triggerEl.classList.remove("ihc-copied-flash");
        }, 800);
      }
    } catch (error) {
      showStatus(error.message || `คัดลอกข้อความ ${platformName} ไม่สำเร็จ`, true);
    }
  }

  function ensurePlatformCopyStyles() {
    if (document.getElementById("ihc-platform-copy-styles")) return;
    const style = document.createElement("style");
    style.id = "ihc-platform-copy-styles";
    style.textContent = `
      [data-ihc-copy-attached] {
        cursor: pointer !important;
        transition: transform 0.12s ease, filter 0.12s ease, background 0.15s ease;
      }
      [data-ihc-copy-attached]:hover {
        filter: brightness(0.96) !important;
        transform: scale(1.015);
      }
      .ihc-copied-flash {
        animation: ihcCopyPulse 0.8s ease;
      }
      @keyframes ihcCopyPulse {
        0% { transform: scale(1); outline: 3px solid #22c55e; }
        50% { transform: scale(1.05); outline: 3px solid #22c55e; }
        100% { transform: scale(1); outline: 3px solid transparent; }
      }
    `;
    document.head.appendChild(style);
  }

  function ensurePlatformCalculatorCopyFeatures() {
    if (!isPlatformCalculatorPage()) {
      document.getElementById("ihc-platform-copy-toolbar")?.remove();
      return;
    }

    const netData = findPlatformNetPrices();
    if (!netData || !netData.shopeePrice) {
      document.getElementById("ihc-platform-copy-toolbar")?.remove();
      return;
    }

    ensurePlatformCopyStyles();

    const { shopeePrice, lazadaPrice, tiktokPrice, shopeeCell, lazadaCell, tiktokCell, netRow } = netData;

    const headers = findPlatformHeaders();
    attachPlatformClick(headers.shopeeHeader, "Shopee", () => findPlatformNetPrices()?.shopeePrice || shopeePrice);
    attachPlatformClick(headers.lazadaHeader, "Lazada", () => findPlatformNetPrices()?.lazadaPrice || lazadaPrice);
    attachPlatformClick(headers.tiktokHeader, "TikTok", () => findPlatformNetPrices()?.tiktokPrice || tiktokPrice);

    attachPlatformClick(shopeeCell, "Shopee", () => findPlatformNetPrices()?.shopeePrice || shopeePrice);
    attachPlatformClick(lazadaCell, "Lazada", () => findPlatformNetPrices()?.lazadaPrice || lazadaPrice);
    attachPlatformClick(tiktokCell, "TikTok", () => findPlatformNetPrices()?.tiktokPrice || tiktokPrice);

    const table = document.querySelector("table");
    if (table) {
      const ths = [...table.querySelectorAll("th")];
      const sIdx = ths.findIndex((th) => /Shopee/i.test(th.innerText || ""));
      const lIdx = ths.findIndex((th) => /Lazada/i.test(th.innerText || ""));
      const tIdx = ths.findIndex((th) => /TikTok/i.test(th.innerText || ""));

      if (sIdx >= 0 && lIdx >= 0 && tIdx >= 0) {
        const bodyRows = [...table.querySelectorAll("tbody tr")];
        bodyRows.forEach((r) => {
          const cells = [...r.querySelectorAll("td, th")];
          if (cells[sIdx]) attachPlatformClick(cells[sIdx], "Shopee", () => findPlatformNetPrices()?.shopeePrice || shopeePrice);
          if (cells[lIdx]) attachPlatformClick(cells[lIdx], "Lazada", () => findPlatformNetPrices()?.lazadaPrice || lazadaPrice);
          if (cells[tIdx]) attachPlatformClick(cells[tIdx], "TikTok", () => findPlatformNetPrices()?.tiktokPrice || tiktokPrice);
        });
      }
    }

    let toolbar = document.getElementById("ihc-platform-copy-toolbar");
    const targetParent = (netRow && netRow.closest("table")?.parentElement) ||
                         document.querySelector("table")?.parentElement ||
                         (netRow && netRow.parentElement);

    if (!targetParent) return;

    if (!toolbar) {
      toolbar = document.createElement("div");
      toolbar.id = "ihc-platform-copy-toolbar";
      Object.assign(toolbar.style, {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: "10px",
        margin: "12px 0",
        padding: "10px 14px",
        background: "linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)",
        border: "1.5px solid #e2e8f0",
        borderRadius: "10px",
        boxShadow: "0 2px 8px rgba(0,0,0,0.04)"
      });
      toolbar.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:13.5px;color:#1e293b;">
          <span style="font-size:16px;">📋</span>
          <span>ก๊อบปี้สเปก + ราคาขายสุทธิ:</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <button type="button" data-copy-platform="Shopee" title="คลิกเพื่อก๊อบปี้ข้อความ Shopee" style="background:#ee4d2d;color:#fff;border:0;border-radius:8px;padding:8px 16px;font-weight:700;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;box-shadow:0 2px 6px rgba(238,77,45,0.25);transition:all 0.15s ease;">
            <span>🟠 ก๊อบปี้ Shopee</span>
            <span class="ihc-price-badge" style="background:rgba(255,255,255,0.25);padding:1px 6px;border-radius:6px;font-size:12px;"></span>
          </button>
          <button type="button" data-copy-platform="Lazada" title="คลิกเพื่อก๊อบปี้ข้อความ Lazada" style="background:#0f146d;color:#fff;border:0;border-radius:8px;padding:8px 16px;font-weight:700;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;box-shadow:0 2px 6px rgba(15,20,109,0.25);transition:all 0.15s ease;">
            <span>🔵 ก๊อบปี้ Lazada</span>
            <span class="ihc-price-badge" style="background:rgba(255,255,255,0.25);padding:1px 6px;border-radius:6px;font-size:12px;"></span>
          </button>
          <button type="button" data-copy-platform="TikTok" title="คลิกเพื่อก๊อบปี้ข้อความ TikTok" style="background:#000000;color:#fff;border:0;border-radius:8px;padding:8px 16px;font-weight:700;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;box-shadow:0 2px 6px rgba(0,0,0,0.25);transition:all 0.15s ease;">
            <span>⚫ ก๊อบปี้ TikTok</span>
            <span class="ihc-price-badge" style="background:rgba(255,255,255,0.25);padding:1px 6px;border-radius:6px;font-size:12px;"></span>
          </button>
        </div>
      `;

      toolbar.addEventListener("click", async (event) => {
        const btn = event.target.closest("button[data-copy-platform]");
        if (!btn) return;
        event.preventDefault();
        const platform = btn.dataset.copyPlatform;
        const latestNet = findPlatformNetPrices();
        const price = platform === "Shopee" ? latestNet?.shopeePrice
                    : platform === "Lazada" ? latestNet?.lazadaPrice
                    : latestNet?.tiktokPrice;
        await copyPlatformSpecText(platform, price, btn);
      });

      const tableEl = targetParent.querySelector("table") || targetParent;
      if (tableEl && tableEl !== targetParent) {
        targetParent.insertBefore(toolbar, tableEl);
      } else {
        targetParent.prepend(toolbar);
      }
    }

    const shopeeBtnBadge = toolbar.querySelector('button[data-copy-platform="Shopee"] .ihc-price-badge');
    const lazadaBtnBadge = toolbar.querySelector('button[data-copy-platform="Lazada"] .ihc-price-badge');
    const tiktokBtnBadge = toolbar.querySelector('button[data-copy-platform="TikTok"] .ihc-price-badge');
    if (shopeeBtnBadge) shopeeBtnBadge.textContent = shopeePrice ? `${shopeePrice}.-` : "";
    if (lazadaBtnBadge) lazadaBtnBadge.textContent = lazadaPrice ? `${lazadaPrice}.-` : "";
    if (tiktokBtnBadge) tiktokBtnBadge.textContent = tiktokPrice ? `${tiktokPrice}.-` : "";
  }

  function setPlatformInputValue(input, value, pressEnter = false) {
    if (!input) return;
    const strVal = String(value ?? "");
    input.focus();
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set ||
      function (v) { this.value = v; };
    try {
      input.select?.();
      document.execCommand("selectAll", false, null);
      if (strVal === "") {
        document.execCommand("delete", false, null);
      } else {
        document.execCommand("insertText", false, strVal);
      }
    } catch {}
    if (input.value !== strVal) {
      valueSetter.call(input, "");
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward", data: null }));
      valueSetter.call(input, strVal);
      input.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        inputType: "insertText",
        data: strVal
      }));
    }
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "End", code: "End" }));
    if (pressEnter) {
      input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter", code: "Enter", keyCode: 13, which: 13 }));
      input.dispatchEvent(new KeyboardEvent("keypress", { bubbles: true, cancelable: true, key: "Enter", code: "Enter", keyCode: 13, which: 13 }));
      input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, cancelable: true, key: "Enter", code: "Enter", keyCode: 13, which: 13 }));
    }
  }

  function getPlatformRowElement(inputEl) {
    let rowEl = inputEl.closest("tr");
    if (!rowEl) {
      let curr = inputEl.parentElement;
      while (curr && curr !== document.body) {
        const r = curr.getBoundingClientRect();
        if (r.height > 120) break;
        if (r.width > inputEl.getBoundingClientRect().width + 150) rowEl = curr;
        curr = curr.parentElement;
      }
    }
    return rowEl || inputEl.closest("div") || inputEl.parentElement?.parentElement;
  }

  function findPlatformRowInputs(targetInput) {
    const rowEl = getPlatformRowElement(targetInput);
    if (!rowEl) return { titleInput: targetInput, qtyInput: null, priceInput: null };

    const allVisible = [...rowEl.querySelectorAll("input")].filter(isVisibleInput);
    const otherInputs = allVisible.filter((inp) => inp !== targetInput);

    let qtyInput = null;
    let priceInput = null;

    for (const inp of otherInputs) {
      const ph = (inp.placeholder || "").toLowerCase();
      const type = (inp.type || "").toLowerCase();
      const val = (inp.value || "").trim();
      const rect = inp.getBoundingClientRect();

      if (ph.includes("จำนวน") || ph.includes("qty") || (val === "1" && rect.width < 90) || (type === "number" && rect.width < 90)) {
        if (!qtyInput) qtyInput = inp;
      } else if (ph.includes("ราคา") || ph.includes("price") || ph.includes("บาท") || rect.width >= 80) {
        if (!priceInput) priceInput = inp;
      }
    }

    if (!qtyInput && otherInputs.length >= 1) qtyInput = otherInputs[0];
    if (!priceInput && otherInputs.length >= 2) priceInput = otherInputs[1];

    return { titleInput: targetInput, qtyInput, priceInput };
  }

  function extractSpecBuilderSummaryPrices() {
    const text = document.body.innerText || "";
    const baseMatch = text.match(/(?:ราคาสเป[กค]ตั้งต้น|ราคาตั้งต้น|ราคาเซ็ตตั้งต้น)\s*(?:[:\n\r\t ]*)[฿B]?\s*([\d,]+)/i);
    const diffMatch = text.match(/(?:ส่วนต่างอัปเกรด|ส่วนต่าง|ค่าอัปเกรด)\s*(?:[:\n\r\t ]*)[+฿B]?\s*([\d,]+)/i);
    const totalMatch = text.match(/(?:ยอดสุทธิชำระ|ยอดสุทธิ|ราคารวมสุทธิ|รวมทั้งสิ้น)\s*(?:[:\n\r\t ]*)[฿B]?\s*([\d,]+)/i);
    return {
      basePrice: baseMatch ? baseMatch[1].replace(/,/g, "") : "",
      diffPrice: diffMatch ? diffMatch[1].replace(/,/g, "") : "",
      totalPrice: totalMatch ? totalMatch[1].replace(/,/g, "") : ""
    };
  }

  function extractBaseSpecTitle() {
    const badges = [...document.querySelectorAll("*")].filter((el) => {
      if (!el || el.children.length > 2) return false;
      const t = (el.innerText || el.textContent || "").trim();
      return /^(?:สเป[กค]คอมพิวเตอร์ตั้งต้น|รายการสเป[กค]คอมพิวเตอร์ตั้งต้น|สเป[กค]ตั้งต้น|เซ็ตตั้งต้น)$/i.test(t);
    });

    for (const badge of badges) {
      let container = badge.closest(".card, [class*='card'], [class*='box'], div");
      while (container && container !== document.body) {
        const r = container.getBoundingClientRect();
        if (r.height >= 50 && r.width >= 350) break;
        container = container.parentElement;
      }
      if (container) {
        const lines = (container.innerText || "").split("\n")
          .map((l) => l.trim())
          .filter((l) => l && !/^(สเป[กค]คอมพิวเตอร์ตั้งต้น|รายการสเป[กค]คอมพิวเตอร์ตั้งต้น|สเป[กค]ตั้งต้น|เซ็ตตั้งต้น|ค้นหาและเลือก|เลือกสเป[กค]ใหม่|1)$/i.test(l));

        const titleLine = lines.find((l) => l.length >= 12 && (/^[A-Z0-9]+-[A-Z0-9]+/i.test(l) || /AMD|INTEL|RYZEN|CORE|RTX|GTX|RADEON/i.test(l)));
        if (titleLine) return titleLine;
        if (lines[0] && lines[0].length >= 10) return lines[0];
      }
    }

    const fullText = document.body.innerText || "";
    const match = fullText.match(/(?:สเป[กค]คอมพิวเตอร์ตั้งต้น|รายการสเป[กค]คอมพิวเตอร์ตั้งต้น|สเป[กค]ตั้งต้น)\s*[\n\r]+([^\n\r]+)/i);
    if (match && match[1].trim()) {
      return match[1].trim();
    }

    return "";
  }

  function getSingleComponentRow(el) {
    let curr = el;
    while (curr && curr !== document.body) {
      const changeBtns = [...curr.querySelectorAll("button, [role='button']")].filter((b) =>
        /เปลี่ยน|เพิ่มสินค้า/.test((b.innerText || b.textContent || "").trim())
      );
      if (changeBtns.length === 1) {
        const r = curr.getBoundingClientRect();
        if (r.height >= 35 && r.height <= 130 && r.width >= 300) {
          return curr;
        }
      }
      curr = curr.parentElement;
    }
    return el.closest("tr, [class*='row'], div") || el;
  }

  function parseComponentRow(rowEl) {
    const fullText = (rowEl.innerText || "").trim();
    if (!fullText) return null;
    const categoryLine = fullText.split("\n").map((line) => line.trim()).find((line) =>
      /^(?:MONITOR|CASE|POWER\s*SUPPLY|PSU|STORAGE|SSD|MEMORY|RAM|GRAPHIC\s*CARD|VGA|MAINBOARD|COOLING\s*SYSTEM|CS|CPU)\b(?:\s*\([^)]*\))?(?:\s|$)/i.test(line)
    );
    const explicitCategory = categoryLine ? categoryLine.match(/^(MONITOR|CASE|POWER\s*SUPPLY|PSU|STORAGE|SSD|MEMORY|RAM|GRAPHIC\s*CARD|VGA|MAINBOARD|COOLING\s*SYSTEM|CS|CPU)/i)?.[1] : "";
    const oldSpecInput = [...rowEl.querySelectorAll("input, textarea")].some((input) =>
      /^\s*เดิม\s*:/i.test(String(input.value || ""))
    );
    if (oldSpecInput) return null;

    const struckThroughLines = [...rowEl.querySelectorAll("*")]
      .filter((el) => {
        const style = getComputedStyle(el);
        return style.textDecorationLine.includes("line-through") && !(el.children.length > 0 &&
          [...el.children].some((child) => getComputedStyle(child).textDecorationLine.includes("line-through")));
      })
      .flatMap((el) => (el.innerText || el.textContent || "").split("\n"))
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter((line) => line.length > 5);

    const isReplacement = /ทดแทน/i.test(fullText) || [...rowEl.querySelectorAll("i, svg, span")].some((icon) =>
      /replace|refresh|sync|reload/i.test(icon.className || "")
    );

    const priceMatch = fullText.match(/\+\s*([\d,]+)/);
    if (!isReplacement && !priceMatch) return null;

    const upgradePrice = isReplacement ? 0 : (priceMatch ? priceMatch[1].replace(/,/g, "") : 0);

    const hasOldPart = /เดิม\s*:/i.test(fullText);
    const hasUndoBtn = [...rowEl.querySelectorAll("button, [role='button'], a, i, svg")].some((b) => {
      const cls = `${b.className || ""} ${b.getAttribute("title") || ""} ${b.getAttribute("aria-label") || ""}`.toLowerCase();
      const txt = (b.innerText || b.textContent || "").trim();
      return /↺|undo|reset|คืนค่า|ย้อนกลับ/.test(cls) || /↺|คืนค่า|ย้อนกลับ/.test(txt);
    });

    if (!hasOldPart && !hasUndoBtn && !isReplacement && !priceMatch) return null;

    let newTitle = "";
    const lines = fullText.split("\n").map((l) => l.trim()).filter(Boolean);
    const oldLineIndex = lines.findIndex((l) => /^เดิม\s*:/i.test(l));

    if (oldLineIndex !== -1) {
      const oldSpecTitle = lines[oldLineIndex].replace(/^เดิม\s*:\s*/i, "").trim();
      const nextLineIsUpgrade = lines.slice(oldLineIndex + 1).some((line) =>
        /^\+\s*[\d,]+/.test(line) || /^ทดแทน(?:\s|$)/i.test(line)
      );
      if (oldSpecTitle && !nextLineIsUpgrade) return null;
    }

    if (oldLineIndex !== -1 && lines[oldLineIndex + 1]) {
      const nextLine = lines[oldLineIndex + 1];
      if (!/^\+\s*[\d,]+/.test(nextLine) &&
          !/^(เปลี่ยน|เพิ่มสินค้า|↺|ทดแทน)$/i.test(nextLine) &&
          !struckThroughLines.some((oldTitle) => nextLine.includes(oldTitle) || oldTitle.includes(nextLine))) {
        newTitle = nextLine;
      }
    }

    if (!newTitle) {
      const candidates = lines.filter((l) => {
        if (/^เดิม\s*:/i.test(l)) return false;
        if (/^\+\s*[\d,]+/.test(l)) return false;
        if (/^(เปลี่ยน|เพิ่มสินค้า|รีเซ็ต|ลบ|คืนค่า|↺|แนะนำอัปเกรด|ลดงบ|ทดแทน)$/i.test(l)) return false;
        if (/^(CPU|Mainboard|VGA|RAM|SSD|PSU|CASE|CS|Monitor|อุปกรณ์เสริม)\s*:?$/i.test(l)) return false;
        if (struckThroughLines.some((oldTitle) => l.includes(oldTitle) || oldTitle.includes(l))) return false;
        return l.length > 5;
      });
      if (candidates.length > 0) {
        newTitle = candidates[0];
      }
    }

    newTitle = newTitle
      .replace(/^(?:CPU|Mainboard|VGA|RAM|SSD|PSU|CASE|CS|Monitor)\s*:\s*/i, "")
      .replace(/^\+\s*[\d,]+\s*/, "")
      .trim();

    if (!newTitle || newTitle.length < 3) return null;

    const cleanTitle = newTitle
      .replace(/^\+?\s*(?:อั[พฟ]เกรด|ทดแทน)\s*/i, "")
      .replace(/^(?:(?:CPU|MAINBOARD|VGA|RAM|SSD|PSU|CASE|CS|MONITOR|COOLER|COOLING\s+SYSTEM|GRAPHIC\s+CARD|MEMORY|STORAGE|POWER\s+SUPPLY|ACCESSORY)(?:\s*\([^)]*\))?\s*[:：-]?\s*)+/i, "")
      .trim();
    const prefix = isReplacement ? "+ทดแทน " : "+อัพเกรด ";
    const formattedTitle = `${prefix}${cleanTitle}`;
    const quantityInput = rowEl.querySelector('input[type="number"], input[name*="qty" i], input[placeholder*="จำนวน"]');
    const quantityMatch = fullText.match(/[x×]\s*(\d+)\s*ชิ้น/i);

    return {
      title: formattedTitle,
      rawTitle: cleanTitle,
      category: explicitCategory,
      price: upgradePrice,
      qty: quantityInput?.value
        ? Math.max(1, parseInt(quantityInput.value, 10) || 1)
        : (quantityMatch ? Number(quantityMatch[1]) : 1),
      isReplacement
    };
  }

  function extractStandaloneAccessories() {
    const items = [];

    const headerEls = [...document.querySelectorAll("*")].filter((el) => {
      if (!el || el.children.length > 3) return false;
      const t = (el.innerText || el.textContent || "").trim();
      return t.includes("อุปกรณ์เสริม และ สินค้าอิสระ") || t.includes("อุปกรณ์เสริมและสินค้าอิสระ");
    });

    if (headerEls.length === 0) return items;

    let sectionContainer = headerEls[0].closest(".card, [class*='card'], [class*='section'], div");
    while (sectionContainer && sectionContainer !== document.body) {
      if (sectionContainer.querySelectorAll("input, button").length >= 5) break;
      sectionContainer = sectionContainer.parentElement;
    }
    if (!sectionContainer) sectionContainer = document.body;

    const candidateRows = [...sectionContainer.querySelectorAll("tr, [class*='row'], div")].filter((el) => {
      if (!el || el === sectionContainer) return false;
      const r = el.getBoundingClientRect();
      if (r.height < 30 || r.height > 120 || r.width < 350) return false;
      const t = (el.innerText || "");
      const hasOldSpecValue = [...el.querySelectorAll("input, textarea")].some((input) =>
        /^\s*เดิม\s*:/i.test(String(input.value || ""))
      );
      if (hasOldSpecValue || /(?:^|\n)\s*เดิม\s*:/im.test(t)) return false;
      const hasPrice = /[฿B]\s*[\d,]+/.test(t) || /[\d,]+\s*[฿B]/.test(t);
      const hasDeleteOrQty = el.querySelector("button, [role='button'], i, svg") &&
        [...el.querySelectorAll("button, i, svg")].some((b) => /trash|delete|remove|ลบ/.test((b.className || "") + (b.title || "")));
      return hasPrice && hasDeleteOrQty && !t.includes("อุปกรณ์เสริม และ สินค้าอิสระ");
    });

    const seenRows = new Set();
    for (const row of candidateRows) {
      let isNested = false;
      for (const other of seenRows) {
        if (other.contains(row) || row.contains(other)) {
          isNested = true;
          break;
        }
      }
      if (isNested) continue;
      seenRows.add(row);

      const fullText = (row.innerText || "").trim();
      const lines = fullText.split("\n").map((l) => l.trim()).filter(Boolean);

      const priceMatches = [...fullText.matchAll(/฿\s*([\d,]+)|(?:^|\s)B\s*([\d,]+)/gi)];
      let unitPrice = 0;
      if (priceMatches.length > 0) {
        const amount = priceMatches[0][1] || priceMatches[0][2];
        unitPrice = parseInt(amount.replace(/,/g, ""), 10) || 0;
      }

      let qty = 1;
      const qtyInput = row.querySelector("input[type='number'], input[name*='qty' i]");
      if (qtyInput && qtyInput.value) {
        qty = parseInt(qtyInput.value, 10) || 1;
      } else {
        const qtyMatch = fullText.match(/[x×]\s*(\d+)\s*ชิ้น/i);
        if (qtyMatch) qty = parseInt(qtyMatch[1], 10) || 1;
      }

      const titleCandidates = lines.map((line) => {
        if (/^\s*เดิม\s*:/i.test(line)) return "";
        const headerTokens = [
          /รายการ\s*\(\s*\d+\s*\)/i,
          /ราคา\s*\/\s*หน่วย/i,
          /จำนวน/,
          /ราคารวม/
        ];
        if (headerTokens.filter((pattern) => pattern.test(line)).length >= 2) {
          return line.replace(/รายการ\s*\(\s*\d+\s*\)|ราคา\s*\/\s*หน่วย|จำนวน|ราคารวม/gi, " ").replace(/\s+/g, " ").trim();
        }
        return line;
      }).filter((l) => {
        if (!l) return false;
        if (/^\s*เดิม\s*:/i.test(l)) return false;
        if (/^[฿B]\s*[\d,]+/.test(l)) return false;
        if (/^[\d,]+\s*[฿B]/.test(l)) return false;
        if (/^\d{8,}$/.test(l)) return false;
        if (/^\s*รายการ\s*\(\s*\d+\s*\)\s*$/i.test(l)) return false;
        if (/^\s*ราคา\s*\/\s*หน่วย\s*$/i.test(l)) return false;
        if (/^\s*(?:จำนวน|ราคารวม|ลบ|แก้ไข|เพิ่ม|ราคา)\s*$/i.test(l)) return false;
        if (/^\s*\d+\s*[-–]\s*[ก-๙]/u.test(l) || l.includes("สินค้าเหลือน้อย")) return false;
        return l.length > 8 && /[\p{L}]/u.test(l);
      });

      if (titleCandidates.length > 0 && unitPrice > 0) {
        const cleanTitle = titleCandidates[0]
          .replace(/^[฿B\d,\s]+/, "")
          .replace(/\s+/g, " ")
          .trim();
        if (/^\s*(?:รายการ\s*\(\s*\d+\s*\)|ราคา\s*\/\s*หน่วย|จำนวน|ราคารวม)/i.test(cleanTitle)) continue;
        items.push({
          title: cleanTitle,
          rawTitle: cleanTitle,
          price: unitPrice,
          qty: qty,
          isAccessory: true
        });
      }
    }

    return items;
  }

  function extractSpecBuilderUpgradedItems() {
    const rawItems = [];
    const processedRows = new Set();

    const changeBtns = [...document.querySelectorAll("button, [role='button']")].filter((b) => {
      const t = (b.innerText || b.textContent || "").trim();
      return t === "เปลี่ยน" || t === "เพิ่มสินค้า";
    });

    for (const btn of changeBtns) {
      const rowEl = getSingleComponentRow(btn);
      if (rowEl && !processedRows.has(rowEl)) {
        processedRows.add(rowEl);
        const item = parseComponentRow(rowEl);
        if (item) rawItems.push(item);
      }
    }

    const oldPartElements = [...document.querySelectorAll("*")].filter((el) => {
      if (!el || el.children.length > 3) return false;
      const t = el.innerText || el.textContent || "";
      return /เดิม\s*:/i.test(t);
    });

    for (const el of oldPartElements) {
      const rowEl = getSingleComponentRow(el);
      if (rowEl && !processedRows.has(rowEl)) {
        processedRows.add(rowEl);
        const item = parseComponentRow(rowEl);
        if (item) rawItems.push(item);
      }
    }

    const seenTitles = new Set();
    const finalItems = [];
    for (const it of rawItems) {
      if (!it || !it.title) continue;
      const key = (it.rawTitle || it.title).toLowerCase().replace(/\s+/g, " ").trim();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        finalItems.push(it);
      }
    }

    const accessories = extractStandaloneAccessories();
    for (const acc of accessories) {
      finalItems.push(acc);
    }

    return finalItems;
  }

  function extractSpecBuilderData() {
    const prices = extractSpecBuilderSummaryPrices();
    const baseSpecTitle = extractBaseSpecTitle();
    const upgradedItems = extractSpecBuilderUpgradedItems();
    return {
      baseSpecTitle,
      basePrice: prices.basePrice,
      diffPrice: prices.diffPrice,
      totalPrice: prices.totalPrice,
      upgradedItems
    };
  }

  function extractAdmetaCustomerPanelData() {
    const normalizeText = (value) => String(value || "").replace(/\s+/g, " ").trim();
    const isVisibleControl = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    const isDeliveryBtn = (button) => {
      const text = normalizeText(button.innerText || button.textContent);
      if (!text || text.length > 40 || /ที่อยู่จัดส่ง|ค่าจัดส่ง|วิธีจัดส่ง/.test(text)) return false;
      return /(?:^|[\s\p{Emoji_Presentation}\p{Extended_Pictographic}])จัดส่ง(?:$|\s|ฟรี|ถึงบ้าน|พัสดุ|ด่วน|\()/u.test(text);
    };
    const isPickupBtn = (button) => {
      const text = normalizeText(button.innerText || button.textContent);
      if (!text || text.length > 50) return false;
      return /รับที่สาขา|รับเองที่สาขา|รับหน้าร้าน/.test(text);
    };
    const isActiveToggle = (el) => {
      if (!el) return false;
      if (el.classList.contains("on") || el.classList.contains("active")) return true;
      if (el.getAttribute("aria-pressed") === "true" || el.getAttribute("aria-checked") === "true") return true;
      if (el.getAttribute("data-active") === "true" || el.getAttribute("data-state") === "on") return true;
      if (el instanceof HTMLInputElement && el.checked) return true;
      if (el.querySelector('input[type="radio"]:checked, input[type="checkbox"]:checked')) return true;
      return false;
    };
    const hasDeliveryControls = (el) => {
      if (!el) return false;
      const btns = [...el.querySelectorAll("button, [role='button'], label")];
      return btns.some(isDeliveryBtn) || btns.some(isPickupBtn);
    };
    const isTooBroadContainer = (el) => {
      if (!el || el === document.body || el === document.documentElement) return true;
      if (el.querySelector('input[placeholder*="พิมพ์ชื่อเซ็ต"], input[placeholder*="วางลิงก์ DIY"]')) return true;
      const inputCount = el.querySelectorAll("input:not([type='hidden']), textarea").length;
      return inputCount > 20;
    };

    const headingCandidates = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6, legend, span, div, p")]
      .filter((el) => {
        if (el.children.length > 2) return false;
        const text = normalizeText(el.innerText || el.textContent);
        return text === "ข้อมูลลูกค้า" || /^(?:[^\p{L}\p{N}]*\s*)?ข้อมูลลูกค้า(?:\s*\([^)]*\))?$/u.test(text);
      })
      .sort((a, b) => {
        const aExact = normalizeText(a.innerText || a.textContent) === "ข้อมูลลูกค้า" ? 0 : 1;
        const bExact = normalizeText(b.innerText || b.textContent) === "ข้อมูลลูกค้า" ? 0 : 1;
        return aExact - bExact;
      });

    let customerPanel = null;
    for (const heading of headingCandidates) {
      let container = heading;
      let fallbackContainer = null;
      let richContainer = null;
      for (let depth = 0; container && depth < 8 && !isTooBroadContainer(container); depth++, container = container.parentElement) {
        const allControls = [...container.querySelectorAll("input:not([type='hidden']), select, textarea")];
        const visibleInputs = allControls.filter((c) => c.tagName !== "SELECT" && isVisibleControl(c));
        if (allControls.length > 0 && !fallbackContainer) fallbackContainer = container;
        if (visibleInputs.length >= 2 || allControls.length >= 2) {
          if (!fallbackContainer || fallbackContainer.querySelectorAll("input:not([type='hidden']), textarea").length < 2) {
            fallbackContainer = container;
          }
          if (hasDeliveryControls(container) || container.querySelector(".tai-area") || container.querySelector("select")) {
            richContainer = container;
            break;
          }
        }
      }
      customerPanel = richContainer || fallbackContainer;
      if (customerPanel) break;
    }

    let rightPanelScope = customerPanel;
    if (rightPanelScope) {
      let walker = rightPanelScope;
      for (let depth = 0; walker && depth < 3 && !isTooBroadContainer(walker); depth++, walker = walker.parentElement) {
        if (hasDeliveryControls(walker)) {
          rightPanelScope = walker;
          break;
        }
      }
    }

    const readControlValue = (control) => {
      if (!control) return "";
      if (control instanceof HTMLSelectElement) {
        return normalizeText(control.selectedOptions?.[0]?.textContent || control.value || "");
      }
      return String(control.value || "").trim();
    };

    const readCustomerField = (pattern, { excludePattern = null, includeSelect = true } = {}) => {
      if (!customerPanel) return "";
      const selector = includeSelect
        ? "input:not([type='hidden']):not([type='radio']):not([type='checkbox']), textarea, select"
        : "input:not([type='hidden']):not([type='radio']):not([type='checkbox']), textarea";
      const allControls = [...customerPanel.querySelectorAll(selector)];
      const visibleControls = allControls.filter(isVisibleControl);
      const orderedControls = [...visibleControls, ...allControls.filter((c) => !visibleControls.includes(c))];

      const matchesControlMeta = (control) => {
        const attrs = [
          control.getAttribute("aria-label"),
          control.getAttribute("placeholder"),
          control.getAttribute("name"),
          control.id
        ].filter(Boolean).map((v) => String(v).replace(/[_-]+/g, " ").trim());
        if (excludePattern && attrs.some((a) => excludePattern.test(a))) return false;
        return attrs.some((a) => pattern.test(a));
      };

      const attributedControl = orderedControls.find(matchesControlMeta);
      if (attributedControl) return readControlValue(attributedControl);

      const labels = [...customerPanel.querySelectorAll("label, span, div, p")].filter((el) => {
        if (el.children.length > 1) return false;
        const text = normalizeText(el.innerText || el.textContent).replace(/[_-]+/g, " ");
        if (!text || text.length > 40) return false;
        if (excludePattern && excludePattern.test(text)) return false;
        return pattern.test(text);
      });

      for (const label of labels) {
        if (label instanceof HTMLLabelElement && label.htmlFor) {
          const target = document.getElementById(label.htmlFor);
          if (target && customerPanel.contains(target)) {
            return readControlValue(target);
          }
        }
        let container = label.closest("label") || label;
        for (let depth = 0; container && container !== customerPanel.parentElement && depth < 5; depth++, container = container.parentElement) {
          const matching = orderedControls.filter((control) => container.contains(control));
          if (matching.length === 1) {
            return readControlValue(matching[0]);
          }
        }
      }
      return "";
    };

    const toggleScope = rightPanelScope || customerPanel;
    const deliveryCandidates = toggleScope ? [...toggleScope.querySelectorAll("button, [role='button'], label")] : [];
    const activeDeliveryBtn = deliveryCandidates.find((btn) => isDeliveryBtn(btn) && isActiveToggle(btn));
    const activePickupBtn = deliveryCandidates.find((btn) => isPickupBtn(btn) && isActiveToggle(btn));
    const deliveryMode = activeDeliveryBtn ? "delivery" : activePickupBtn ? "pickup" : "";

    const extractShirtSize = () => {
      const scopes = [customerPanel, rightPanelScope].filter(Boolean);
      const isShirtSelect = (select) => {
        const meta = `${select.getAttribute("aria-label") || ""} ${select.name || ""} ${select.id || ""}`;
        if (/ไซส์เสื้อ|เสื้อ|shirt/i.test(meta)) return true;
        const optionTexts = [...select.options].map((opt) => normalizeText(opt.textContent));
        const sizeMatches = optionTexts.filter((t) => /^(?:XS|S|M|L|XL|2XL|3XL|4XL|5XL)$/i.test(t));
        return sizeMatches.length >= 3;
      };

      let rawSize = "";
      for (const scope of scopes) {
        const selects = [...scope.querySelectorAll("select")];
        const shirtSelect = selects.find(isShirtSelect);
        if (shirtSelect) {
          rawSize = normalizeText(shirtSelect.selectedOptions?.[0]?.textContent || shirtSelect.value || "");
          break;
        }
      }

      if (!rawSize) {
        rawSize = readCustomerField(/^(?:ไซส์)?เสื้อ(?:\s|$|:)/i, { includeSelect: true });
      }

      if (!rawSize && toggleScope) {
        const shirtLabels = [...toggleScope.querySelectorAll("label, span, div, p")].filter((el) => {
          if (el.children.length > 1) return false;
          const text = normalizeText(el.innerText || el.textContent);
          return /^(?:ไซส์)?เสื้อ(?:\s|$|:)/i.test(text) && text.length <= 25;
        });
        for (const label of shirtLabels) {
          let container = label.parentElement;
          for (let depth = 0; container && depth < 4 && !isTooBroadContainer(container); depth++, container = container.parentElement) {
            const activeSizeBtn = [...container.querySelectorAll("button, [role='button']")].find((btn) => {
              const txt = normalizeText(btn.innerText || btn.textContent);
              return /^(?:ไม่ระบุ|XS|S|M|L|XL|2XL|3XL|4XL|5XL)$/i.test(txt) && isActiveToggle(btn);
            });
            if (activeSizeBtn) {
              rawSize = normalizeText(activeSizeBtn.innerText || activeSizeBtn.textContent);
              break;
            }
          }
          if (rawSize) break;
        }
      }

      const cleaned = rawSize.replace(/^(?:ไซส์)?เสื้อ\s*/i, "").trim();
      if (!cleaned || /^(?:ไม่ระบุ|-|none|เลือก(?:ไซส์)?เสื้อ?)$/i.test(cleaned)) return "";
      return cleaned;
    };

    const postalAreaElement = (customerPanel || rightPanelScope)?.querySelector(".tai-area") || null;
    const rawPostalArea = postalAreaElement?.classList.contains("empty") ? "" : normalizeText(
      postalAreaElement?.getAttribute("title") ||
      postalAreaElement?.innerText ||
      postalAreaElement?.textContent ||
      ""
    );
    const postalArea = /^(?:-|ไม่พบ|กรอกรหัส|เลือกพื้นที่)/i.test(rawPostalArea) ? "" : rawPostalArea;

    const customerName = readCustomerField(
      /(?:^|\s)(?:ชื่อลูกค้า|ชื่อผู้ซื้อ|ชื่อผู้รับ|ชื่อ\s*นามสกุล|ชื่อ\s*สกุล|ชื่อ|customer\s*name|full\s*name|first\s*name)(?:\s|$|\(|:|\.)/i,
      { excludePattern: /ชื่อเซ็ต|ชื่อสินค้า|ชื่อสเป|ชื่อรุ่น/, includeSelect: false }
    );
    const phoneNumber = readCustomerField(
      /(?:^|\s)(?:เบอร์โทรศัพท์|เบอร์โทร|หมายเลขโทรศัพท์|โทรศัพท์|โทร|เบอร์|phone|tel|mobile)(?:\s|$|\(|:|\.|0x)/i,
      { includeSelect: false }
    );
    const address = readCustomerField(
      /(?:บ้านเลขที่|หมู่\s*\/\s*ซอย|ที่อยู่จัดส่ง|ที่อยู่|address)/i,
      { excludePattern: /รหัสไปรษณีย์|รหัส\s*ปณ/, includeSelect: false }
    );
    const postalCode = readCustomerField(
      /(?:รหัส\s*ปณ\.?|รหัสไปรษณีย์|zipcode|zip\s*code|postal\s*code|postcode)/i,
      { includeSelect: false }
    );
    const subdistrict = readCustomerField(/^(?:แขวง\s*\/\s*ตำบล|ตำบล\s*\/\s*แขวง|ตำบล|แขวง)(?:\s|$|:)/i, { includeSelect: true });
    const district = readCustomerField(/^(?:เขต\s*\/\s*อำเภอ|อำเภอ\s*\/\s*เขต|อำเภอ|เขต)(?:\s|$|:)/i, { includeSelect: true });
    const province = readCustomerField(/^(?:จังหวัด)(?:\s|$|:)/i, { includeSelect: true });
    const deposit = readCustomerField(/^(?:มัดจำ|จ่ายมัดจำ|ยอดมัดจำ|deposit)(?:\s|$|:|\()/i, { includeSelect: false });
    const shirtSize = extractShirtSize();

    return {
      hasCustomerPanel: Boolean(customerPanel),
      customerName,
      phoneNumber,
      address,
      postalCode,
      postalArea,
      subdistrict,
      district,
      province,
      deliveryMode,
      shirtSize,
      deposit
    };
  }

  function extractSpecBuilderFullData() {
    const prices = extractSpecBuilderSummaryPrices();
    const baseSpecTitle = extractBaseSpecTitle();
    const upgradedItems = extractSpecBuilderUpgradedItems().filter((item) => !item.isAccessory);
    const standaloneItems = extractStandaloneAccessories();
    const customerData = extractAdmetaCustomerPanelData();

    const sourceText = `${typeof findCustomerMessage === "function" ? findCustomerMessage() || "" : ""} ${document.body?.innerText || ""}`;
    const pickupDiscountMatch = sourceText.match(/ส่วนลดรับเอง\s*[:：]?\s*\**\s*-\s*[฿B]?\s*([\d,]+)\s*\**/i);
    const note = pickupDiscountMatch
      ? `รับเองหน้าร้านลด ${pickupDiscountMatch[1].replace(/,/g, "")} บาทเรียบร้อย`
      : "";

    let totalPrice = parseFloat(prices.totalPrice || "0") || 0;
    if (!totalPrice && prices.basePrice) {
      totalPrice = (parseFloat(prices.basePrice) || 0) + (parseFloat(prices.diffPrice) || 0);
    }

    const saleOrderData = {
      baseSpecTitle,
      basePrice: prices.basePrice,
      diffPrice: prices.diffPrice,
      totalPrice: totalPrice || prices.totalPrice,
      hasCustomerPanel: customerData.hasCustomerPanel,
      customerName: customerData.customerName,
      phoneNumber: customerData.phoneNumber,
      address: customerData.address,
      postalCode: customerData.postalCode,
      postalArea: customerData.postalArea,
      subdistrict: customerData.subdistrict,
      district: customerData.district,
      province: customerData.province,
      deliveryMode: customerData.deliveryMode,
      shirtSize: customerData.shirtSize,
      deposit: customerData.deposit,
      note,
      upgradedItems,
      standaloneItems
    };
    console.info("[iHAVECPU] Procom customer data extracted", {
      customerName: saleOrderData.customerName,
      phoneNumber: saleOrderData.phoneNumber,
      deliveryMode: saleOrderData.deliveryMode,
      address: saleOrderData.address,
      postalCode: saleOrderData.postalCode,
      postalArea: saleOrderData.postalArea,
      subdistrict: saleOrderData.subdistrict,
      district: saleOrderData.district,
      province: saleOrderData.province,
      shirtSize: saleOrderData.shirtSize,
      deposit: saleOrderData.deposit
    });
    return saleOrderData;
  }

  function extractSpecDIYSaleOrderData() {
    const categoryOrder = [
      "CPU", "Cooling System", "Mainboard", "Graphic card", "Memory",
      "Storage", "Power Supply", "Case", "Monitor"
    ];
    const categoryRank = new Map(categoryOrder.map((category, index) => [category, index]));
    const rowByTitle = new Map();
    const processedRows = new Set();
    const productImages = [...document.querySelectorAll("img[alt]")];

    for (const image of productImages) {
      const title = String(image.alt || "").replace(/\s+/g, " ").trim();
      if (!title) continue;

      let row = image;
      while (row && row !== document.body) {
        const rowText = (row.innerText || "").replace(/\s+/g, " ").trim();
        const changeButtons = [...row.querySelectorAll("button, [role='button']")].filter((button) =>
          /^\s*เปลี่ยน\s*$/.test((button.innerText || button.textContent || "").trim())
        );
        if (changeButtons.length === 1 && /฿\s*[\d,]+|(?:^|\s)B\s+[\d,]+/i.test(rowText) && rowText.length < 1200) break;
        row = row.parentElement;
      }
      if (!row || row === document.body) continue;
      if (processedRows.has(row)) continue;
      processedRows.add(row);

      const rowText = (row.innerText || "").replace(/\s+/g, " ").trim();
      const priceMatch = rowText.match(/฿\s*([\d,]+)|(?:^|\s)B\s+([\d,]+)/i);
      if (!priceMatch) continue;
      const price = Number((priceMatch[1] || priceMatch[2]).replace(/,/g, ""));
      if (!Number.isFinite(price)) continue;

      const quantityMatch = rowText.match(/(?:^|\s)(\d+)\s+(?:฿|B\s*)[\d,]+/i);
      const product = {
        title,
        category: detectSpecDIYCategory(title),
        price,
        qty: Math.max(1, Number(quantityMatch?.[1]) || 1)
      };
      const key = `${title.toLowerCase()}|${price}`;
      const existing = rowByTitle.get(key);
      if (existing) existing.qty += product.qty;
      else rowByTitle.set(key, product);
    }

    const parts = [];
    const standaloneItems = extractStandaloneAccessories();
    const claimedCategories = new Set();
    for (const product of rowByTitle.values()) {
      if (!categoryRank.has(product.category) || claimedCategories.has(product.category)) {
        standaloneItems.push({ title: product.title, price: product.price, qty: product.qty });
        continue;
      }
      claimedCategories.add(product.category);
      parts.push(product);
    }
    parts.sort((left, right) => categoryRank.get(left.category) - categoryRank.get(right.category));

    const bodyText = document.body?.innerText || "";
    const totalMatch = bodyText.match(/(?:ยอดสุทธิชำระ|ยอดสุทธิ|ราคารวมสุทธิ|รวมทั้งสิ้น)\s*(?:[:\n\r\t ]*)[฿B]?\s*([\d,]+)/i);
    const customerData = extractAdmetaCustomerPanelData();

    const saleOrderData = {
      parts,
      standaloneItems,
      totalPrice: totalMatch ? totalMatch[1].replace(/,/g, "") : "",
      hasCustomerPanel: customerData.hasCustomerPanel,
      customerName: customerData.customerName,
      phoneNumber: customerData.phoneNumber,
      address: customerData.address,
      postalCode: customerData.postalCode,
      postalArea: customerData.postalArea,
      subdistrict: customerData.subdistrict,
      district: customerData.district,
      province: customerData.province,
      deliveryMode: customerData.deliveryMode,
      shirtSize: customerData.shirtSize,
      note: ""
    };
    console.info("[iHAVECPU] DIY customer data extracted", {
      customerName: saleOrderData.customerName,
      phoneNumber: saleOrderData.phoneNumber,
      deliveryMode: saleOrderData.deliveryMode,
      address: saleOrderData.address,
      postalCode: saleOrderData.postalCode,
      postalArea: saleOrderData.postalArea,
      subdistrict: saleOrderData.subdistrict,
      district: saleOrderData.district,
      province: saleOrderData.province,
      shirtSize: saleOrderData.shirtSize
    });
    return saleOrderData;
  }

  function detectSpecDIYCategory(title) {
    const text = String(title || "").replace(/\s+/g, " ").trim();
    if (/^(?:CASE\s*FAN|FAN|COOLING\s*SYSTEM|CPU\s*COOLER|COOLER|AIO)\b/i.test(text)) return "Cooling System";
    if (/^CPU\b/i.test(text)) return "CPU";
    if (/^MAINBOARD\b/i.test(text)) return "Mainboard";
    if (/^(?:GRAPHIC\s*CARD|VGA)\b/i.test(text)) return "Graphic card";
    if (/^(?:MEMORY|RAM)\b/i.test(text)) return "Memory";
    if (/^(?:STORAGE|SSD|M\.2)\b/i.test(text)) return "Storage";
    if (/^(?:POWER\s*SUPPLY|PSU)\b/i.test(text)) return "Power Supply";
    if (/^CASE\b/i.test(text)) return "Case";
    if (/^MONITOR\b/i.test(text)) return "Monitor";
    return "Accessory";
  }

  function findDIYButton() {
    const elements = [...document.querySelectorAll("button, a, [role='button'], span, div")].filter((el) => {
      if (!el || el.id === "ihc-spec-to-sale-order-btn") return false;
      const t = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
      return /โหมด\s*DIY/i.test(t) && t.length <= 25 && !t.includes("จัดสเปกคอมพิวเตอร์");
    });

    if (elements.length === 0) return null;

    for (const el of elements) {
      const btnEl = el.closest("button, a, [role='button']");
      if (btnEl) return btnEl;
    }
    return elements[0];
  }

  function ensureSpecBuilderToSaleOrderButton() {
    if (!isSpecBuilderPage()) {
      document.getElementById("ihc-spec-to-sale-order-btn")?.remove();
      return;
    }

    const diyBtn = findDIYButton();
    if (!diyBtn || !diyBtn.parentElement) {
      // Do NOT insert anywhere else - wait specifically for the DIY button in header
      return;
    }

    let btn = document.getElementById("ihc-spec-to-sale-order-btn");
    if (btn) {
      if (diyBtn.previousElementSibling !== btn) {
        diyBtn.insertAdjacentElement("beforebegin", btn);
      }
      return;
    }

    btn = document.createElement("button");
    btn.id = "ihc-spec-to-sale-order-btn";
    btn.type = "button";
    btn.title = "ลงเครื่องลูกค้าหน้าร้าน (ส่งสเปกไปหน้าสร้างคำสั่งซื้อ)";
    btn.innerHTML = `<span style="font-size:12px;line-height:1;display:inline-flex;align-items:center;">💻</span> <span>ลงเครื่องหน้าร้าน</span>`;

    if (diyBtn.className) {
      btn.className = diyBtn.className;
    }

    btn.style.cssText = `
      display: inline-flex !important;
      align-items: center !important;
      justify-content: center !important;
      gap: 4px !important;
      width: auto !important;
      max-width: max-content !important;
      height: 28px !important;
      min-height: 26px !important;
      max-height: 30px !important;
      padding: 2px 10px !important;
      margin: 0 4px !important;
      border-radius: 9999px !important;
      background: linear-gradient(135deg, #d71920 0%, #b91c1c 100%) !important;
      color: #ffffff !important;
      font-size: 12px !important;
      font-weight: 700 !important;
      font-family: inherit !important;
      line-height: 1 !important;
      border: none !important;
      cursor: pointer !important;
      white-space: nowrap !important;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.18) !important;
      flex-shrink: 0 !important;
      vertical-align: middle !important;
      transition: all 0.15s ease !important;
      box-sizing: border-box !important;
    `;

    btn.addEventListener("mouseenter", () => {
      btn.style.filter = "brightness(1.15)";
      btn.style.transform = "translateY(-1px)";
    });
    btn.addEventListener("mouseleave", () => {
      btn.style.filter = "none";
      btn.style.transform = "none";
    });

    btn.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();

      const specData = extractSpecBuilderFullData();
      if (!specData.baseSpecTitle) {
        showStatus("ไม่พบข้อมูลสเปกคอมพิวเตอร์ กรุณาเลือกสเปกตั้งต้นก่อน", true);
        return;
      }

      btn.disabled = true;
      const oldHtml = btn.innerHTML;
      btn.innerHTML = `<span>⏳</span> <span>กำลังส่งข้อมูล...</span>`;

      try {
        const response = await chrome.runtime.sendMessage({
          type: "OPEN_SALE_ORDER_WITH_SPEC_DATA",
          data: specData
        });
        if (!response?.ok) {
          showStatus(response?.error || "ส่งข้อมูลไปยังหน้าขายหน้าร้านไม่สำเร็จ", true);
        } else {
          showStatus("ส่งสเปกลงเครื่องลูกค้าหน้าร้านแล้ว กรุณาตรวจสอบข้อมูล", false);
        }
      } catch (err) {
        showStatus(err.message || "ส่งข้อมูลไปยังหน้าขายหน้าร้านไม่สำเร็จ", true);
      } finally {
        setTimeout(() => {
          btn.disabled = false;
          btn.innerHTML = oldHtml;
        }, 1500);
      }
    });

    diyBtn.insertAdjacentElement("beforebegin", btn);
  }

  function ensureSpecDIYToSaleOrderButton() {
    if (!isSpecDIYPage()) {
      document.getElementById("ihc-diy-spec-to-sale-order-btn")?.remove();
      return;
    }

    const branchButton = [...document.querySelectorAll("button")].find((button) =>
      (button.innerText || button.textContent || "").includes("เช็คสาขาที่มีของครบ")
    );
    if (!branchButton?.parentElement) return;

    let button = document.getElementById("ihc-diy-spec-to-sale-order-btn");
    if (button) {
      if (button.nextElementSibling !== branchButton) {
        branchButton.insertAdjacentElement("beforebegin", button);
      }
      return;
    }

    button = document.createElement("button");
    button.id = "ihc-diy-spec-to-sale-order-btn";
    button.type = "button";
    button.textContent = "ลงเครื่องหน้าร้าน";
    Object.assign(button.style, {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      gap: "6px",
      height: "36px",
      padding: "0 14px",
      marginRight: "8px",
      border: "0",
      borderRadius: "9999px",
      background: "linear-gradient(135deg, #d71920 0%, #b91c1c 100%)",
      color: "#fff",
      font: "700 13px Arial,Tahoma,sans-serif",
      cursor: "pointer",
      whiteSpace: "nowrap",
      boxShadow: "0 2px 6px rgba(185, 28, 28, .25)"
    });
    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();

      const diyData = extractSpecDIYSaleOrderData();
      if (diyData.parts.length === 0 && diyData.standaloneItems.length === 0) {
        showStatus("ไม่พบรายการสินค้าในสเป็ค DIY นี้ กรุณาตรวจสอบข้อมูลก่อน", true);
        return;
      }
      if (!diyData.totalPrice) {
        showStatus("ไม่พบยอดสุทธิชำระจาก AdMeta จึงยังไม่ส่งข้อมูล", true);
        return;
      }

      button.disabled = true;
      const originalLabel = button.textContent;
      button.textContent = "กำลังส่งข้อมูล...";
      try {
        const response = await chrome.runtime.sendMessage({
          type: "OPEN_SALE_ORDER_WITH_DIY_DATA",
          data: diyData
        });
        if (!response?.ok) {
          showStatus(response?.error || "ส่งข้อมูล DIY ไปยังหน้าขายหน้าร้านไม่สำเร็จ", true);
        } else {
          showStatus("ส่งสเป็ค DIY ไปยังหน้าขายหน้าร้านแล้ว กรุณาตรวจสอบข้อมูลโดยไม่ต้องบันทึก", false);
        }
      } catch (error) {
        showStatus(error.message || "ส่งข้อมูล DIY ไปยังหน้าขายหน้าร้านไม่สำเร็จ", true);
      } finally {
        button.disabled = false;
        button.textContent = originalLabel;
      }
    });

    branchButton.insertAdjacentElement("beforebegin", button);
  }

  function ensureSpecBuilderToPlatformButton() {
    if (!isSpecBuilderPage()) {
      document.getElementById("ihc-spec-to-platform-calc-btn")?.remove();
      return;
    }

    if (document.getElementById("ihc-spec-to-platform-calc-btn")) return;

    const targetActionBtn =
      findPlatformButton(/คำนวณบิล/) ||
      findPlatformButton(/พิมพ์\s*A6/) ||
      findCalculateButton() ||
      findResetButton();
    if (!targetActionBtn || !targetActionBtn.parentElement) return;

    const btn = document.createElement("button");
    btn.id = "ihc-spec-to-platform-calc-btn";
    btn.type = "button";
    btn.innerHTML = `<span style="font-size:15px;">🛒</span> <span>คำนวณราคาแพลตฟอร์ม</span>`;
    Object.assign(btn.style, {
      marginLeft: "8px",
      padding: "8px 16px",
      borderRadius: "8px",
      border: "none",
      background: "linear-gradient(135deg, #f97316 0%, #ea580c 100%)",
      color: "#ffffff",
      font: "700 14px Arial,Tahoma,sans-serif",
      cursor: "pointer",
      display: "inline-flex",
      alignItems: "center",
      gap: "6px",
      boxShadow: "0 2px 8px rgba(234, 88, 12, 0.35)",
      transition: "all 0.15s ease"
    });

    btn.addEventListener("mouseenter", () => {
      btn.style.filter = "brightness(1.08)";
      btn.style.transform = "translateY(-1px)";
    });
    btn.addEventListener("mouseleave", () => {
      btn.style.filter = "none";
      btn.style.transform = "none";
    });

    btn.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();

      const specData = extractSpecBuilderData();
      if (!specData.baseSpecTitle && (!specData.upgradedItems || specData.upgradedItems.length === 0)) {
        showStatus("ไม่พบข้อมูลสเปกคอมพิวเตอร์ กรุณาเลือกสเปกตั้งต้นก่อน", true);
        return;
      }

      btn.disabled = true;
      const oldHtml = btn.innerHTML;
      btn.innerHTML = `<span>⏳</span> <span>กำลังส่งไปหน้าคำนวณราคา...</span>`;

      try {
        const response = await chrome.runtime.sendMessage({
          type: "OPEN_PLATFORM_CALC_WITH_SPEC_DATA",
          data: specData
        });
        if (!response?.ok) {
          showStatus(response?.error || "ส่งข้อมูลไปยังหน้าคำนวณราคาแพลตฟอร์มไม่สำเร็จ", true);
        } else {
          showStatus("ส่งสเปกและรายการอัปเกรดไปยังหน้าคำนวณราคาแพลตฟอร์มแล้ว", false);
        }
      } catch (err) {
        showStatus(err.message || "ส่งข้อมูลไปยังหน้าคำนวณราคาแพลตฟอร์มไม่สำเร็จ", true);
      } finally {
        setTimeout(() => {
          btn.disabled = false;
          btn.innerHTML = oldHtml;
        }, 1200);
      }
    });

    targetActionBtn.parentElement.appendChild(btn);
  }

  function findPlatformComsetPopupCard(targetInput, specCode) {
    const inputRect = targetInput.getBoundingClientRect();
    const code = (specCode || "").trim().toLowerCase();

    const allCandidates = [...document.querySelectorAll("*")].filter((el) => {
      if (!el || el === targetInput || el.contains(targetInput) || targetInput.contains(el)) return false;
      if (["INPUT", "HTML", "BODY", "TABLE", "TBODY", "TR", "THEAD"].includes(el.tagName)) return false;
      if (el.id?.startsWith("ihc-")) return false;

      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;

      const r = el.getBoundingClientRect();
      if (r.top < inputRect.top + 5) return false;
      if (r.top > inputRect.bottom + 120) return false;
      if (r.right < inputRect.left - 20 || r.left > inputRect.right + 50) return false;
      if (r.width < 120 || r.height < 25 || r.height > 200) return false;

      const text = (el.innerText || el.textContent || "").trim().toLowerCase();
      const hasCode = code && text.includes(code);
      const hasBranchOrPrice = text.includes("สาขา") || text.includes("สต็อก") || /฿\s*[\d,]+/.test(text);

      return hasCode || hasBranchOrPrice;
    });

    if (allCandidates.length === 0) return null;

    const cardWithImg = allCandidates.find((el) => el.querySelector("img") && el.children.length >= 2);
    if (cardWithImg) return cardWithImg;

    allCandidates.sort((a, b) => (b.querySelector("img") ? 1 : 0) - (a.querySelector("img") ? 1 : 0));
    return allCandidates[0];
  }

  function clickPopupCardDeep(el) {
    if (!el) return;
    const opts = { bubbles: true, cancelable: true, view: window };

    const innerTarget = el.querySelector("img") || el.querySelector("span, p, div") || el;
    innerTarget.dispatchEvent(new PointerEvent("pointerdown", opts));
    innerTarget.dispatchEvent(new MouseEvent("mousedown", opts));
    innerTarget.dispatchEvent(new PointerEvent("pointerup", opts));
    innerTarget.dispatchEvent(new MouseEvent("mouseup", opts));
    innerTarget.click();

    if (innerTarget !== el) {
      el.dispatchEvent(new PointerEvent("pointerdown", opts));
      el.dispatchEvent(new MouseEvent("mousedown", opts));
      el.dispatchEvent(new PointerEvent("pointerup", opts));
      el.dispatchEvent(new MouseEvent("mouseup", opts));
      el.click();
    }
  }

  async function selectPlatformComsetFromDropdown(targetInput, specCode) {
    const code = (specCode || "").trim().toLowerCase();
    const startedAt = Date.now();

    while (Date.now() - startedAt < 5000) {
      const card = findPlatformComsetPopupCard(targetInput, code);
      if (card) {
        clickPopupCardDeep(card);
        await new Promise((r) => setTimeout(r, 250));
        const rowEl = getPlatformRowElement(targetInput);
        const rowText = (rowEl?.innerText || "");
        if (/CPU\s*:|Mainboard\s*:|Graphic\s*card\s*:/i.test(rowText)) {
          return true;
        }
        clickPopupCardDeep(card);
        return true;
      }
      await new Promise((r) => setTimeout(r, 100));
    }

    targetInput.focus();
    targetInput.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "ArrowDown", code: "ArrowDown", keyCode: 40, which: 40 }));
    targetInput.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, cancelable: true, key: "ArrowDown", code: "ArrowDown", keyCode: 40, which: 40 }));
    await new Promise((r) => setTimeout(r, 150));
    targetInput.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter", code: "Enter", keyCode: 13, which: 13 }));
    targetInput.dispatchEvent(new KeyboardEvent("keypress", { bubbles: true, cancelable: true, key: "Enter", code: "Enter", keyCode: 13, which: 13 }));
    targetInput.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, cancelable: true, key: "Enter", code: "Enter", keyCode: 13, which: 13 }));
    return false;
  }

  async function populatePlatformCalculatorFromSpec({ baseSpecTitle, basePrice, upgradedItems, resetFirst = true }) {
    if (isLoginPage()) {
      throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองคำนวณราคาสินค้าแพลตฟอร์มอีกครั้ง");
    }
    if (!isPlatformCalculatorPage()) {
      throw new Error("กรุณาเปิดหน้าคำนวณราคาแพลตฟอร์มก่อน");
    }

    await waitFor(() => {
      if (isLoginPage()) {
        throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองคำนวณราคาสินค้าแพลตฟอร์มอีกครั้ง");
      }
      return findPlatformButton(/เพิ่มสินค้าปกติ|เพิ่มสินค้าทั่วไป|เพิ่มสินค้า\s*DIY|เพิ่มคอมเซ็ต|เพิ่มเซ็ต/i);
    }, 15000, "ไม่พบปุ่มเพิ่มสินค้าบนหน้าคำนวณราคาแพลตฟอร์ม");

    if (resetFirst) {
      showStatus("กำลังรีเซ็ตรายการเก่าในหน้าคำนวณราคา...", false);
      await clearPlatformCalculatorItems();
      await new Promise((r) => setTimeout(r, 200));
    }

    if (baseSpecTitle && baseSpecTitle.trim()) {
      const cleanBaseTitle = baseSpecTitle.trim();
      const specCode = cleanBaseTitle.split(/\s+/)[0];
      showStatus(`กำลังเพิ่มคอมเซ็ต "${specCode}"...`, false);

      const beforeSet = new Set(findPlatformSearchRowInputs());
      const comsetBtn = findPlatformButton(/เพิ่มคอมเซ็ต|เพิ่มเซ็ต|คอมเซ็ต/i);
      if (!comsetBtn) throw new Error("ไม่พบปุ่ม 'เพิ่มคอมเซ็ต'");
      comsetBtn.click();

      const targetInput = await waitFor(() => {
        const currentRowInputs = findPlatformSearchRowInputs();
        const newRowInput = currentRowInputs.find((inp) => !beforeSet.has(inp));
        if (newRowInput) return newRowInput;
        const emptyRowInput = currentRowInputs[currentRowInputs.length - 1];
        if (emptyRowInput && (emptyRowInput.value || "").trim() === "") return emptyRowInput;
        return null;
      }, 10000, "กดเพิ่มคอมเซ็ตแล้วแต่ไม่พบช่องค้นหาชื่อสินค้า");

      try {
        targetInput.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch {}

      setPlatformInputValue(targetInput, specCode, false);
      await new Promise((r) => setTimeout(r, 300));

      await selectPlatformComsetFromDropdown(targetInput, specCode);

      await new Promise((r) => setTimeout(r, 400));
      const { priceInput } = findPlatformRowInputs(targetInput);
      if (priceInput && (!priceInput.value || priceInput.value.trim() === "" || priceInput.value.trim() === "0") && basePrice) {
        setPlatformInputValue(priceInput, String(basePrice), false);
      }
    }

    if (Array.isArray(upgradedItems) && upgradedItems.length > 0) {
      for (let i = 0; i < upgradedItems.length; i++) {
        const item = upgradedItems[i];
        showStatus(`กำลังเพิ่มรายการสินค้า (${i + 1}/${upgradedItems.length}): ${item.title.substring(0, 32)}...`, false);

        const beforeSet = new Set(findPlatformSearchRowInputs());
        const normalBtn = findPlatformButton(/เพิ่มสินค้าปกติ|เพิ่มสินค้าทั่วไป|เพิ่มรายการ|เพิ่มสินค้า(?!\s*DIY)/i);
        if (!normalBtn) throw new Error("ไม่พบปุ่ม 'เพิ่มสินค้าปกติ'");
        normalBtn.click();

        const normalInput = await waitFor(() => {
          const currentRowInputs = findPlatformSearchRowInputs();
          const newRowInput = currentRowInputs.find((inp) => !beforeSet.has(inp));
          if (newRowInput) return newRowInput;
          const emptyRowInput = currentRowInputs[currentRowInputs.length - 1];
          if (emptyRowInput && (emptyRowInput.value || "").trim() === "") return emptyRowInput;
          return null;
        }, 10000, "กดเพิ่มสินค้าปกติแล้วแต่ไม่พบช่องค้นหาชื่อสินค้า");

        try {
          normalInput.scrollIntoView({ behavior: "smooth", block: "center" });
        } catch {}

        setPlatformInputValue(normalInput, item.title, false);
        await new Promise((r) => setTimeout(r, 200));

        const { priceInput, qtyInput } = findPlatformRowInputs(normalInput);
        if (priceInput && item.price !== undefined && item.price !== null) {
          setPlatformInputValue(priceInput, String(item.price), false);
        }
        if (qtyInput && item.qty) {
          setPlatformInputValue(qtyInput, String(item.qty), false);
        }

        await new Promise((r) => setTimeout(r, 200));
      }
    }

    await new Promise((r) => setTimeout(r, 450));
    const startCalcBtn = findPlatformButton(/เริ่มคำนวณราคาขายสุทธิ|เริ่มคำนวณราคา/i);
    if (startCalcBtn) {
      try {
        startCalcBtn.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch {}
      startCalcBtn.click();
    }

    showStatus(`นำเข้าสเป็คหลักและรายการอัปเกรด ${upgradedItems?.length || 0} รายการพร้อมคำนวณราคาขายสุทธิแล้ว!`, false);
    return { ok: true, upgradedCount: upgradedItems?.length || 0 };
  }

  function findPlatformDIYModalInput(beforeInputs = null) {
    const allVisible = [...document.querySelectorAll("input")].filter(isVisibleInput);
    if (beforeInputs) {
      const newlyAdded = allVisible.find((inp) => !beforeInputs.has(inp));
      if (newlyAdded) return newlyAdded;
    }
    for (const inp of allVisible) {
      const ph = `${inp.placeholder || ""} ${inp.getAttribute("aria-label") || ""}`;
      if (/วางลิงก์\s*DIY|ลิงก์\s*DIY|ihavecpu\.com\/diy/i.test(ph)) return inp;
    }
    const dialogs = [...document.querySelectorAll(".modal, [role='dialog'], [class*='modal'], div")]
      .filter((el) => {
        if (!el || el.children.length === 0) return false;
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") return false;
        const txt = el.innerText || "";
        return txt.includes("ดึงสเปคจัดคอมพิวเตอร์ DIY") || txt.includes("วางลิงก์ DIY");
      });
    for (const d of dialogs) {
      const inp = [...d.querySelectorAll("input")].find(isVisibleInput);
      if (inp) return inp;
    }
    return null;
  }

  async function addPlatformCalculatorItem({ kind, title, diyUrl, resetFirst = false }) {
    if (isLoginPage()) {
      throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองคำนวณราคาสินค้าแพลตฟอร์มอีกครั้ง");
    }
    if (!isPlatformCalculatorPage()) {
      throw new Error("กรุณาเปิดหน้าคำนวณราคาแพลตฟอร์มก่อน");
    }

    await waitFor(() => {
      if (isLoginPage()) {
        throw new Error("กรุณาเข้าสู่ระบบ AdMeta ก่อน แล้วลองคำนวณราคาสินค้าแพลตฟอร์มอีกครั้ง");
      }
      return findPlatformButton(/เพิ่มสินค้าปกติ|เพิ่มสินค้าทั่วไป|เพิ่มสินค้า\s*DIY|เพิ่มคอมเซ็ต|เพิ่มเซ็ต/i);
    }, 15000, "ไม่พบปุ่มเพิ่มสินค้าบนหน้าคำนวณราคาแพลตฟอร์ม");

    if (resetFirst) {
      const clearRes = await clearPlatformCalculatorItems();
      if (!clearRes.cleared) {
        return { ok: false, needsPageReload: true };
      }
    }

    if (kind === "diy") {
      if (!diyUrl) throw new Error("ไม่พบลิงก์สเป็ค DIY");
      let modalInput = findPlatformDIYModalInput();
      if (!modalInput) {
        const beforeInputs = new Set([...document.querySelectorAll("input")].filter(isVisibleInput));
        const diyBtn = findPlatformButton(/เพิ่มสินค้า\s*DIY|ดึงสเป[กค]\s*DIY|วางลิงก์\s*DIY/i);
        if (!diyBtn) throw new Error("ไม่พบปุ่ม 'เพิ่มสินค้า DIY'");
        diyBtn.click();
        modalInput = await waitFor(
          () => findPlatformDIYModalInput(beforeInputs),
          10000,
          "เปิดหน้าต่างดึงสเปค DIY แล้วแต่ไม่พบช่องวางลิงก์ DIY"
        );
      }
      setPlatformInputValue(modalInput, diyUrl, false);
      setTimeout(() => {
        const confirmBtn = findPlatformButton(/ยืนยันดึงข้อมูล|ดึงข้อมูล|ยืนยัน|ตกลง|นำเข้า/i);
        if (confirmBtn) confirmBtn.click();
      }, 250);
      return { ok: true, kind: "diy", diyUrl };
    }

    const cleanTitle = (title || "").trim();
    if (!cleanTitle) throw new Error("ไม่พบชื่อรายการสินค้า");

    const isComset = kind === "comset";
    const buttonRegex = isComset
      ? /เพิ่มคอมเซ็ต|เพิ่มเซ็ต|คอมเซ็ต/i
      : /เพิ่มสินค้าปกติ|เพิ่มสินค้าทั่วไป|เพิ่มรายการ|เพิ่มสินค้า(?!\s*DIY)/i;

    const existingRowInputs = findPlatformSearchRowInputs();
    let targetInput = existingRowInputs.find((inp) => {
      if ((inp.value || "").trim() !== "") return false;
      const hasPcSetBadge = rowHasPcSetBadge(inp);
      return isComset ? hasPcSetBadge : !hasPcSetBadge;
    });

    if (!targetInput) {
      const beforeSet = new Set(existingRowInputs);
      const beforeAllVisible = new Set([...document.querySelectorAll("input")].filter(isVisibleInput));
      const addBtn = findPlatformButton(buttonRegex);
      if (!addBtn) {
        throw new Error(isComset ? "ไม่พบปุ่ม 'เพิ่มคอมเซ็ต'" : "ไม่พบปุ่ม 'เพิ่มสินค้าปกติ'");
      }
      addBtn.click();
      targetInput = await waitFor(() => {
        const currentRowInputs = findPlatformSearchRowInputs();
        const newRowInput = currentRowInputs.find((inp) => !beforeSet.has(inp));
        if (newRowInput) return newRowInput;
        const emptyRowInput = currentRowInputs[currentRowInputs.length - 1];
        if (emptyRowInput && (emptyRowInput.value || "").trim() === "") return emptyRowInput;
        const allVis = [...document.querySelectorAll("input")].filter(isVisibleInput);
        const anyNew = allVis.find((inp) => !beforeAllVisible.has(inp));
        return anyNew || null;
      }, 10000, "กดเพิ่มรายการแล้วแต่ไม่พบช่องค้นหาชื่อสินค้า");
    }

    try {
      targetInput.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch {}
    setPlatformInputValue(targetInput, cleanTitle, false);

    return { ok: true, kind: isComset ? "comset" : "normal", title: cleanTitle };
  }

  function showStatus(message, isError) {
    let status = document.getElementById("ihavecpu-admeta-status");
    if (!status) {
      status = document.createElement("div");
      status.id = "ihavecpu-admeta-status";
      Object.assign(status.style, {
        position: "fixed",
        right: "18px",
        bottom: "18px",
        zIndex: "2147483647",
        maxWidth: "420px",
        padding: "12px 16px",
        borderRadius: "10px",
        boxShadow: "0 4px 18px rgba(0,0,0,.22)",
        font: "14px/1.5 Arial,Tahoma,sans-serif",
        color: "#fff"
      });
      document.body.appendChild(status);
    }
    status.style.background = isError ? "#a61b1b" : "#176b3a";
    status.textContent = message;
    status.style.display = "block";
    clearTimeout(status.__hideTimer);
    status.__hideTimer = setTimeout(() => { status.style.display = "none"; }, 7000);
  }

  function showUpdateNotice() {
    // ผู้ใช้ต้องการให้อัปเดตอัตโนมัติเบื้องหลัง ไม่ต้องแสดงกล่องแจ้งเตือนขึ้นมาบนหน้าเว็บอีกต่อไป
    document.getElementById("ihavecpu-update-notice")?.remove();
  }

  chrome.storage.local.get({ updateStatus: null }).then(({ updateStatus }) => {
    if (updateStatus && (updateStatus.diskNeedsReload || updateStatus.remoteHasNewer)) {
      showUpdateNotice(updateStatus);
    }
  }).catch(() => {});

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.updateStatus) {
      showUpdateNotice(changes.updateStatus.newValue);
    }
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "TRIGGER_PROTOCOL_UPDATER") {
      try {
        const iframe = document.createElement("iframe");
        iframe.style.display = "none";
        iframe.src = "ihavecpu-updater://update";
        document.body.appendChild(iframe);
        setTimeout(() => iframe.remove(), 4000);
      } catch {}
      return;
    }
    if (message?.type === "SHOW_UPDATE_NOTICE") {
      showUpdateNotice(message.status);
      return;
    }
    if (message?.type === "CHECK_UNSAVED_INPUT") {
      if (/^\/admin\/platform\/calculator/i.test(location.pathname)) {
        const hasRows = findPlatformSearchRowInputs().some((inp) => (inp.value || "").trim().length > 0);
        sendResponse({
          hasUnsaved: hasRows,
          title: document.title?.trim() || "AdMeta Platform Calculator"
        });
        return;
      }
      sendResponse({
        hasUnsaved: false,
        title: document.title?.trim() || "AdMeta Spec Builder V2"
      });
      return;
    }
    if (message?.type === "ADD_PLATFORM_CALC_ITEM") {
      addPlatformCalculatorItem(message)
        .then(sendResponse)
        .catch((error) => sendResponse({ ok: false, error: error.message || "เพิ่มรายการในหน้าคำนวณราคาแพลตฟอร์มไม่สำเร็จ" }));
      return true;
    }
    if (message?.type === "POPULATE_PLATFORM_CALC_FROM_SPEC") {
      populatePlatformCalculatorFromSpec(message)
        .then(sendResponse)
        .catch((error) => sendResponse({ ok: false, error: error.message || "นำเข้าสเปกและรายการอัปเกรดไม่สำเร็จ" }));
      return true;
    }
    if (message?.type === "SHOW_STATUS") {
      showStatus(message.message || "", message.isError === true);
      return;
    }
    if (message?.type !== "CALCULATE_ADMETA_DIY_MESSAGE") return;
    calculateDIYMessage(message.diyUrl)
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: error.message || "คำนวณสเป็ค DIY ใน AdMeta ไม่สำเร็จ" }));
    return true;
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "SEARCH_ADMETA_SPEC") {
      searchSpecInBuilder(message.searchTerm)
        .then(sendResponse)
        .catch((error) => sendResponse({ ok: false, error: error.message || "ค้นหาสเป็คใน AdMeta ไม่สำเร็จ" }));
      return true;
    }
    if (message?.type !== "OPEN_PROMO_SET_FOR_UPGRADE") return;
    openPromoSetForUpgrade(message.searchTerm)
      .then(sendResponse)
      .catch((error) => sendResponse({ ok: false, error: error.message || "เปิดเซ็ตโปรใน AdMeta ไม่สำเร็จ" }));
    return true;
  });

  document.addEventListener("keydown", (event) => {
    if (!chrome?.runtime?.id) return;
    if (event.key !== "Enter") return;
    const target = event.target;
    if (!target || target.tagName !== "INPUT") return;
    const historyInput = findHistorySearchInput();
    if (historyInput && target === historyInput) return;
    const mainInput = findMainBuilderSearchInput();
    if (!mainInput || target !== mainInput) return;
    const val = (target.value || "").trim();
    if (!SB_HISTORY_CODE_REGEX.test(val)) return;

    event.preventDefault();
    event.stopPropagation();
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (valueSetter) {
      valueSetter.call(target, "");
      target.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward", data: null }));
    }
    showStatus(`กำลังเปิดประวัติและโหลดสเปก "${val.toUpperCase()}"...`, false);
    loadSpecFromHistory(val)
      .then(() => showStatus(`โหลดสเปก "${val.toUpperCase()}" จากประวัติเรียบร้อยแล้ว`, false))
      .catch((error) => showStatus(error.message || "โหลดสเปกจากประวัติไม่สำเร็จ", true));
  }, true);

  ensurePlatformCalculatorResetButton();
  ensurePlatformCalculatorCopyFeatures();
  ensureSpecBuilderToPlatformButton();
  ensureSpecBuilderToSaleOrderButton();
  ensureSpecDIYToSaleOrderButton();
  const calcResetIntervalId = window.setInterval(() => {
    if (!chrome?.runtime?.id) {
      clearInterval(calcResetIntervalId);
      return;
    }
    ensurePlatformCalculatorResetButton();
    ensurePlatformCalculatorCopyFeatures();
    ensureSpecBuilderToPlatformButton();
    ensureSpecBuilderToSaleOrderButton();
    ensureSpecDIYToSaleOrderButton();
  }, 700);
})();
