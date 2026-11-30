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

  // Helper: Sleep
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
  }

  function setNativeTextareaValue(textarea, val) {
    if (!textarea) return;
    const strVal = String(val ?? "");
    textarea.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set ||
      function (v) { this.value = v; };
    setter.call(textarea, strVal);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    textarea.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // Type into MUI Autocomplete input to trigger query & dropdown
  async function typeInMUIAutocomplete(input, text) {
    if (!input) return;
    input.focus();
    input.select?.();
    document.execCommand("selectAll", false, null);
    document.execCommand("delete", false, null);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await sleep(50);
    if (text) {
      document.execCommand("insertText", false, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await sleep(200);
  }

  // Find visible open listbox options
  function getOpenAutocompleteOptions() {
    const listboxes = [...document.querySelectorAll('.MuiAutocomplete-listbox, [role="listbox"]')];
    const visibleListbox = listboxes.find((lb) => {
      const rect = lb.getBoundingClientRect();
      return rect.height > 10 && rect.width > 50;
    });
    if (!visibleListbox) return [];
    return [...visibleListbox.querySelectorAll('li, [role="option"]')];
  }

  // Wait for MUI Autocomplete options
  async function waitForAutocompleteOptions(timeoutMs = 4000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const options = getOpenAutocompleteOptions();
      if (options.length > 0) return options;
      await sleep(150);
    }
    return [];
  }

  // Helper: map text to component category
  function detectComponentCategory(title) {
    const t = String(title || "").trim();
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

  // Helper: Check if spec name has built-in monitor
  function isMonitorIncludedInBaseSpec(title) {
    const t = String(title || "");
    // E.g. NOV26-RDTP-005 ... / 23.X" 100Hz or / 24" 165Hz
    if (/\/\s*\d{2}(?:\.[0-9X]+)?["”]\s*\d+\s*Hz/i.test(t)) return true;
    if (/\bRDTP\b/i.test(t)) return true;
    return false;
  }

  // Fill Contact and Address info (Requirement 5)
  async function fillContactAndAddress() {
    console.log("[iHAVECPU] Filling Contact & Address...");
    // 1. Contact
    const contactInput = document.querySelector('input[name="contact"]');
    if (contactInput) setNativeInputValue(contactInput, "รับเองสาขานครนายก");

    // 2. Firstname & Lastname
    const fnInput = document.querySelector('input[name="firstname"]');
    if (fnInput) setNativeInputValue(fnInput, "รับเอง");

    const lnInput = document.querySelector('input[name="lastname"]');
    if (lnInput) setNativeInputValue(lnInput, "สาขานครนายก");

    // 3. Address
    const addrInput = document.querySelector('input[name="address"], textarea[name="address"]');
    if (addrInput) {
      if (addrInput.tagName === "TEXTAREA") setNativeTextareaValue(addrInput, "รับเองสาขานครนายก");
      else setNativeInputValue(addrInput, "รับเองสาขานครนายก");
    }

    // 4. Zipcode: 26130 -> select หนองแสง,ปากพลี,นครนายก 26130
    const zipInput = document.querySelector('input[name="zipcode"], input[placeholder*="รหัสไปรษณีย์"]');
    if (zipInput) {
      await typeInMUIAutocomplete(zipInput, "26130");
      const options = await waitForAutocompleteOptions(3500);
      const targetOption = options.find((opt) => {
        const text = (opt.innerText || opt.textContent || "").trim();
        return text.includes("หนองแสง") || text.includes("ปากพลี") || text.includes("26130");
      }) || options[0];

      if (targetOption) {
        targetOption.click();
        await sleep(300);
      }
    }
  }

  // Fill Pricing (Requirement 4)
  async function fillPricing({ totalPrice, deposit, note, selfPickupDiscount }) {
    console.log("[iHAVECPU] Filling Pricing...", { totalPrice, deposit, note, selfPickupDiscount });

    // Note (หมายเหตุ)
    let finalNote = note || "";
    if (selfPickupDiscount && selfPickupDiscount > 0) {
      const discountText = `ลดส่วนลดรับเอง ${Number(selfPickupDiscount).toLocaleString("en-US")} บาทเรียบร้อย`;
      finalNote = finalNote ? `${discountText} ${finalNote}` : discountText;
    }
    const noteInput = document.querySelector('textarea[name="note"], input[name="note"]');
    if (noteInput && finalNote) {
      if (noteInput.tagName === "TEXTAREA") setNativeTextareaValue(noteInput, finalNote);
      else setNativeInputValue(noteInput, finalNote);
    }

    // Total Price
    const totalInput = document.querySelector('input[name="totalpriceall"]');
    if (totalInput && totalPrice) {
      setNativeInputValue(totalInput, totalPrice);
    }

    // Deposit (จ่ายมัดจำ)
    const depositInput = document.querySelector('input[name="deposit"]');
    const numDeposit = parseFloat(String(deposit || "0").replace(/,/g, "")) || 0;
    const numTotal = parseFloat(String(totalPrice || "0").replace(/,/g, "")) || 0;

    if (depositInput) {
      if (numDeposit > 0) {
        setNativeInputValue(depositInput, numDeposit);
      } else {
        setNativeInputValue(depositInput, "0");
      }
    }

    // COD (เก็บปลายทาง)
    // เก็บปลายทาง คือราคาที่หักมัดจำหักส่วนลดแล้ว ส่วนราคารวมทั้งหมดจะไม่หักจากมัดจำ ถ้าลูกค้าชำระเต็มจำนวนหรือยอดมัดจำเท่ายอดสินค้าแล้วไม่ต้องใส่ยอดเก็บปลายทาง
    const codInput = document.querySelector('input[name="cod"]');
    if (codInput) {
      const remainingBalance = Math.max(0, numTotal - numDeposit);
      if (remainingBalance > 0 && numDeposit < numTotal) {
        setNativeInputValue(codInput, remainingBalance);
      } else {
        setNativeInputValue(codInput, "0");
      }
    }
  }

  // Requirement 3.1: Procom set & Upgrade handling
  async function handleProcomOrder(data) {
    const { baseSpecTitle, upgradedItems = [], accessories = [], shirtSize, totalPrice, deposit, note, selfPickupDiscount } = data;

    // 1. Ensure radio button "โปรคอมเซต" is selected
    const procomRadio = document.querySelector('input[value="procom"]');
    if (procomRadio && !procomRadio.checked) {
      const label = procomRadio.closest("label") || procomRadio;
      label.click();
      await sleep(400);
    }

    // 2. Select Proset
    const prosetInput = document.getElementById("proset");
    if (!prosetInput) {
      throw new Error("หาไม่พบช่องค้นหาโปรคอมเซต (id='proset')");
    }

    // Extract search query from baseSpecTitle (e.g. "DEC26-D4-003")
    const codeMatch = (baseSpecTitle || "").match(/^[A-Z0-9]+-[A-Z0-9-]+/i);
    const searchQuery = codeMatch ? codeMatch[0] : (baseSpecTitle || "").slice(0, 40);

    console.log("[iHAVECPU] Searching proset:", searchQuery);
    await typeInMUIAutocomplete(prosetInput, searchQuery);
    const prosetOptions = await waitForAutocompleteOptions(5000);
    if (prosetOptions.length === 0) {
      showStatus(`ไม่พบรายการโปรคอมเซต "${searchQuery}" ในระบบ กรุณาตรวจสอบรหัสเซ็ต`, true, 6000);
    } else {
      // Find matching option
      const matchingOpt = prosetOptions.find((opt) => {
        const text = (opt.innerText || opt.textContent || "").toLowerCase();
        return text.includes(searchQuery.toLowerCase());
      }) || prosetOptions[0];

      matchingOpt.click();
      await sleep(1000);
    }

    // 3. Upgrades / Replacements (Requirement 3.1)
    for (const item of upgradedItems) {
      const rawTitle = item.rawTitle || item.title?.replace(/^\+?(?:อั[พฟ]เกรด|ทดแทน)\s*/i, "") || "";
      if (!rawTitle) continue;

      const category = detectComponentCategory(rawTitle);
      console.log(`[iHAVECPU] Handling upgrade for ${category}: ${rawTitle}`);

      // Find the row containing this category
      // Look for the "อัพเกรด" button for this category
      let upgradeBtn = null;
      const allButtons = [...document.querySelectorAll("button")];
      for (const btn of allButtons) {
        const text = (btn.innerText || btn.textContent || "").trim();
        if (text === "อัพเกรด" || text.includes("อัพเกรด")) {
          // Check if parent or row has this category name
          const row = btn.closest(".MuiGrid-root, tr, div");
          const rowText = (row?.innerText || "");
          if (rowText.toLowerCase().includes(category.toLowerCase())) {
            upgradeBtn = btn;
            break;
          }
        }
      }

      if (upgradeBtn) {
        upgradeBtn.click();
        await sleep(400);
      }

      // Look for the upgrade input for this category (id=category e.g. id="CPU" or placeholder="อัพเกรด ...")
      let upgradeInput = document.getElementById(category);
      if (!upgradeInput) {
        upgradeInput = [...document.querySelectorAll('input')].find((inp) => {
          const ph = (inp.placeholder || "").toLowerCase();
          return ph.includes("อัพเกรด") && ph.includes(category.toLowerCase());
        });
      }

      if (!upgradeInput) {
        console.warn(`[iHAVECPU] Could not find upgrade input for category: ${category}`);
        continue;
      }

      // Search & match loop:
      // "ถ้าไม่เจอรายการให้ลบตัวท้ายออกทีละตัวจนกว่าจะเจอตัวที่ชื่อเหมือนสุดและถ้ามีหลายรายการให้เตือนว่า มีสินค้าหลายรายการโปรดเลือกรายการที่เหมาะสม ระบบจะไม่ลบชื่อสินค้าตรงช่องอัพเกรดออกแล้วทำขั้นตอนต่อไป"
      let currentQuery = rawTitle;
      let matched = false;

      while (currentQuery.length >= 4) {
        await typeInMUIAutocomplete(upgradeInput, currentQuery);
        const opts = await waitForAutocompleteOptions(2000);

        if (opts.length === 1) {
          opts[0].click();
          matched = true;
          await sleep(300);
          break;
        } else if (opts.length > 1) {
          // Check if one matches closely
          const exact = opts.find((o) => (o.innerText || "").trim().toLowerCase() === currentQuery.toLowerCase());
          if (exact) {
            exact.click();
            matched = true;
            await sleep(300);
            break;
          }
          // Multiple items matched: warn user and do NOT delete text
          showStatus(`มีสินค้าหลายรายการโปรดเลือกรายการที่เหมาะสม (หมวด ${category})`, false, 6000);
          matched = true;
          break;
        }

        // 0 matches: trim one char from the end
        currentQuery = currentQuery.slice(0, -1).trim();
        await sleep(100);
      }

      if (!matched) {
        // If still no match found, type back the original rawTitle and proceed
        await typeInMUIAutocomplete(upgradeInput, rawTitle);
      }
    }

    // 4. Standalone Accessories / Added products (Requirement 3.2)
    for (const acc of accessories) {
      await addProductFieldRow(acc.title || acc.rawTitle, acc.qty || 1, acc.price || 0);
    }

    // 5. Check Monitor rule for Free Gift IHC-102 (Requirement 3.2)
    // "ให้ตรวจสอบกรณีที่เป็นเซ็ตโปรที่เป็น DEC26-D4-003 ... และมีจอร่วมด้วยไม่ว่าจะเป็นจอตัวใดก็ตาม ให้เพิ่มสินค้าแถม IHC-102 ให้ด้วย ต้องไม่ใช่เซ็ตโปรที่เป็นเซ็ตเครื่องพร้อมจอนะเพราะหน้าเว็บจะเลือกให้อยู่แล้ว"
    const hasBuiltInMonitor = isMonitorIncludedInBaseSpec(baseSpecTitle);
    const hasAddedMonitor = [...upgradedItems, ...accessories].some((it) => {
      const t = it.title || it.rawTitle || "";
      return detectComponentCategory(t) === "Monitor";
    });

    if (!hasBuiltInMonitor && hasAddedMonitor) {
      console.log("[iHAVECPU] Non-monitor proset has monitor included -> adding free gift IHC-102");
      await addProductFieldRow("IHC-102", 1, 0);
    }

    // 6. Check Shirt size (Requirement 3.3)
    // "ตรวจสอบ ขนาดไซเสื้อ ที่หน้า spec-builder-v2 บันทึกเป็นขนาดเท่าไหร่ให้สินค้าเพิ่มเติม แล้วใส่แค่ เสื้อ ตามด้วยขนาด เช่น เสื้อ L"
    if (shirtSize) {
      const shirtTitle = `เสื้อ ${shirtSize.trim()}`;
      console.log(`[iHAVECPU] Adding shirt size: ${shirtTitle}`);
      await addProductFieldRow(shirtTitle, 1, 0);
    }

    // 7. Contact & Address
    await fillContactAndAddress();

    // 8. Pricing & Note
    await fillPricing({ totalPrice, deposit, note, selfPickupDiscount });

    showStatus("✅ กรอกข้อมูลลงเครื่องลูกค้าหน้าร้านเรียบร้อยแล้ว — ไม่ได้กดบันทึก กรุณาตรวจสอบความถูกต้องด้วยตนเอง", false, 8000);
  }

  // Helper: Click "เพิ่มสินค้าเพิ่มเติม" and fill row
  async function addProductFieldRow(productName, qty = 1, price = 0) {
    console.log(`[iHAVECPU] Adding product field: ${productName} (qty: ${qty}, price: ${price})`);
    const addBtn = [...document.querySelectorAll("button")].find((b) => {
      const t = (b.innerText || b.textContent || "").trim();
      return t === "เพิ่มสินค้าเพิ่มเติม";
    });
    if (!addBtn) {
      console.warn("[iHAVECPU] Could not find 'เพิ่มสินค้าเพิ่มเติม' button");
      return;
    }

    const currentRowsCount = document.querySelectorAll('input[id*="addProductField["][id*="].name"]').length;
    addBtn.click();
    await sleep(400);

    // Wait for the new row input to appear
    const newNameInput = document.querySelector(`input[id="addProductField[${currentRowsCount}].name"]`) ||
      [...document.querySelectorAll('input[id*="addProductField["][id*="].name"]')].pop();

    if (newNameInput) {
      await typeInMUIAutocomplete(newNameInput, productName);
      const opts = await waitForAutocompleteOptions(2500);
      if (opts.length > 0) {
        const matching = opts.find((o) => (o.innerText || "").toLowerCase().includes(productName.toLowerCase())) || opts[0];
        matching.click();
        await sleep(300);
      }
    }

    // Set quantity if > 1
    if (qty > 1) {
      const qtyInput = document.querySelector(`input[name="addProductField[${currentRowsCount}].qty"]`);
      if (qtyInput) setNativeInputValue(qtyInput, qty);
    }

    // Set price if specified
    if (price && price > 0) {
      const priceInput = document.querySelector(`input[name="addProductField[${currentRowsCount}].price"]`);
      if (priceInput) setNativeInputValue(priceInput, price);
    }
  }

  // Requirement 6: DIY / Manual mode
  async function handleDIYOrder(data) {
    const { parts = [], totalPrice, deposit, note, shirtSize, selfPickupDiscount } = data;

    // 1. Select radio "จัดสเปกเอง"
    const manualRadio = document.querySelector('input[value="manual"]');
    if (manualRadio && !manualRadio.checked) {
      const label = manualRadio.closest("label") || manualRadio;
      label.click();
      await sleep(500);
    }

    // 2. Fill each DIY part into manual spec fields
    for (const part of parts) {
      const cat = detectComponentCategory(part.title || part.category || "");
      console.log(`[iHAVECPU] Manual DIY Part: [${cat}] ${part.title} (${part.price})`);

      // In manual mode, each category has an autocomplete input (id=cat or placeholder)
      let catInput = document.getElementById(cat);
      if (!catInput) {
        catInput = [...document.querySelectorAll("input")].find((inp) => {
          const ph = (inp.placeholder || "").toLowerCase();
          return ph.includes(cat.toLowerCase());
        });
      }

      if (catInput) {
        await typeInMUIAutocomplete(catInput, part.title);
        const opts = await waitForAutocompleteOptions(2500);
        if (opts.length > 0) {
          const matching = opts.find((o) => (o.innerText || "").toLowerCase().includes((part.title || "").toLowerCase())) || opts[0];
          matching.click();
          await sleep(300);
        }
      }

      // Price input for category (name="CPU_price", etc.)
      const priceInput = document.querySelector(`input[name="${cat}_price"]`);
      if (priceInput && part.price) {
        setNativeInputValue(priceInput, part.price);
      }
    }

    // 3. Shirt size if any
    if (shirtSize) {
      await addProductFieldRow(`เสื้อ ${shirtSize.trim()}`, 1, 0);
    }

    // 4. Contact & Address
    await fillContactAndAddress();

    // 5. Pricing & Note
    await fillPricing({ totalPrice, deposit, note, selfPickupDiscount });

    showStatus("✅ กรอกข้อมูลจัดสเปกเอง (DIY) ลงเครื่องลูกค้าหน้าร้านเรียบร้อยแล้ว — ไม่ได้กดบันทึก กรุณาตรวจสอบความถูกต้องด้วยตนเอง", false, 8000);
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

      handleProcomOrder(message.data || {})
        .then(() => sendResponse({ ok: true }))
        .catch((err) => {
          showStatus(err.message || "เกิดข้อผิดพลาดในการกรอกข้อมูล", true);
          sendResponse({ ok: false, error: err.message });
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

      handleDIYOrder(message.data || {})
        .then(() => sendResponse({ ok: true }))
        .catch((err) => {
          showStatus(err.message || "เกิดข้อผิดพลาดในการกรอกข้อมูล DIY", true);
          sendResponse({ ok: false, error: err.message });
        });
      return true;
    }

    return false;
  });
})();
