(() => {
  const currentExtVer = chrome?.runtime?.getManifest?.()?.version || "2.5.27";
  if (window.__ihavecpuCopyInstalled === currentExtVer && window.__ihavecpuCopyRuntimeAlive?.()) return;
  window.__ihavecpuCopyInstalled = currentExtVer;
  window.__ihavecpuCopyRuntimeAlive = () => Boolean(chrome?.runtime?.id);

  const STYLE_ID = "ihavecpu-copy-style";
  const BUTTON_ID = "ihavecpu-copy-floating-button";
  const ZAAPI_PANEL_ID = "ihavecpu-zaapi-search-panel";
  const ZAAPI_STYLE_ID = "ihavecpu-zaapi-search-styles";
  document.getElementById(BUTTON_ID)?.remove();
  document.getElementById(`${BUTTON_ID}-launcher`)?.remove();
  document.getElementById(ZAAPI_PANEL_ID)?.remove();
  document.getElementById(`${ZAAPI_PANEL_ID}-launcher`)?.remove();
  document.getElementById(STYLE_ID)?.remove();
  document.getElementById(ZAAPI_STYLE_ID)?.remove();
  document.getElementById("ihavecpu-update-notice")?.remove();
  const ZAAPI_SELECTORS = {
    editors: ['[contenteditable="true"]', "textarea", '[role="textbox"]'],
    textarea: "textarea",
    contentEditable: '[contenteditable="true"]',
    imageComposer: "#conversation-input-toolbox-panel, [data-testid='conversation-input-toolbox-panel'], .cs-input-toolbox, [class*='toolbox'], [class*='input-toolbox'], [class*='composer'], [class*='chat-input'], [class*='conversation-input'], footer, form",
    imageInputs: 'input[type="file"]'
  };

  function clean(s) {
    return (s || "").replace(/\s+/g, " ").trim();
  }

  function visible(el) {
    if (!el) return false;
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
  }

  function extract() {
    const titleSelectors = [
      "main h1", "h1", "[class*='product'] [class*='title']",
      "[class*='Product'] [class*='Title']", "meta[property='og:title']"
    ];
    let title = "";
    for (const selector of titleSelectors) {
      const el = document.querySelector(selector);
      if (!el) continue;
      title = selector.startsWith("meta[") ? clean(el.content) :
        (visible(el) ? clean(el.innerText || el.textContent) : "");
      if (title && title.length > 4) break;
    }
    title = title.replace(/\s*[|–-]\s*iHAVECPU\s*$/i, "").trim();

    let price = "";
    const h1El = document.querySelector("main h1, h1");
    const h1Rect = h1El && visible(h1El) ? h1El.getBoundingClientRect() : null;
    const priceMetadataSelectors = [
      "meta[property='product:price:amount']",
      "meta[itemprop='price']",
      "[itemprop='price']"
    ];
    const priceSelectors = [
      "[class*='price']", "[id*='price']", "[class*='Price']", "[id*='Price']"
    ];
    const candidates = [];
    const isExcludedPrice = (el) => {
      if (!el || !(el instanceof Element)) return false;
      const excluded = /old|original|regular|installment|monthly|strike|cross|compare|was-price|list-price|line.?through|is-old|discount-percent|badge/i;
      if (el.matches("del, s, strike, [aria-label*='installment' i]")) return true;
      for (let parent = el; parent && parent !== document.body; parent = parent.parentElement) {
        if (excluded.test(`${parent.className || ""} ${parent.id || ""}`)) return true;
        if (parent.matches("del, s, strike")) return true;
        const tdLine = getComputedStyle(parent).textDecorationLine || getComputedStyle(parent).textDecoration || "";
        if (tdLine.includes("line-through")) return true;
      }
      return false;
    };
    const getCleanPriceText = (el) => {
      if (el.matches("meta")) return clean(el.content || "");
      const attrVal = el.getAttribute("content") || el.getAttribute("value");
      if (attrVal) return clean(attrVal);
      if (el.children.length === 0) return clean(el.innerText || el.textContent || "");
      let parts = [];
      for (const node of el.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          const t = clean(node.nodeValue || "");
          if (t) parts.push(t);
        } else if (node.nodeType === Node.ELEMENT_NODE && !isExcludedPrice(node) && node.children.length === 0) {
          const t = clean(node.innerText || node.textContent || "");
          if (t) parts.push(t);
        }
      }
      return clean(parts.join(" "));
    };
    const addPriceCandidate = (el, metadataPriority) => {
      if (isExcludedPrice(el) || (!visible(el) && !el.matches("meta"))) return;
      const txt = getCleanPriceText(el);
      if (!txt || /ราคาปกติ|ราคาเดิม|ราคาก่อนลด|ผ่อน|ต่อเดือน|รายเดือน|ประหยัด|original price|regular price|installment|monthly/i.test(txt)) return;
      const match = txt.match(/฿\s*[\d,]+(?:\.\d{1,2})?|[\d,]+(?:\.\d{1,2})?\s*บาท|^[\d,]+(?:\.\d{1,2})?$/);
      if (!match) return;
      const value = clean(match[0]).replace(/\s+/g, "");
      const rect = el.getBoundingClientRect();
      const description = `${el.className || ""} ${el.id || ""} ${el.getAttribute("itemprop") || ""}`;
      const fontSize = el.matches("meta") ? 16 : (parseFloat(getComputedStyle(el).fontSize) || 14);
      const nearH1Bonus = h1Rect && rect.top >= h1Rect.top - 40 && rect.top <= h1Rect.bottom + 360 ? 45 : 0;
      const fontSizeBonus = fontSize >= 20 ? 25 : (fontSize >= 17 ? 10 : 0);
      candidates.push({
        value: /^฿/.test(value) ? value : `฿${value.replace(/\s*บาท$/, "")}`,
        score: metadataPriority +
          nearH1Bonus +
          fontSizeBonus +
          (/(current|sale|product).*price|price.*(current|sale|product)/i.test(description) ? 10 : 0) +
          (rect.width < 500 && rect.height < 100 ? 2 : 0) - (txt.length > 100 ? 3 : 0)
      });
    };
    for (const selector of priceMetadataSelectors) {
      for (const el of document.querySelectorAll(selector)) {
        addPriceCandidate(el, 100);
      }
    }
    for (const selector of priceSelectors) {
      for (const el of document.querySelectorAll(selector)) {
        addPriceCandidate(el, 15);
      }
    }
    for (const el of document.querySelectorAll("main *, [class*='product'] *, [class*='Product'] *")) {
      if (el.children.length <= 3) {
        addPriceCandidate(el, 0);
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    if (candidates.length) price = candidates[0].value;
    if (!price) {
      const fallback = [...document.querySelectorAll("body *")]
        .filter((el) => el.children.length <= 2 && visible(el) && !isExcludedPrice(el))
        .map((el) => getCleanPriceText(el))
        .find((text) => text && !/ราคาปกติ|ราคาเดิม|ราคาก่อนลด|ผ่อน|ต่อเดือน|รายเดือน|installment|monthly/i.test(text) &&
          /฿\s*[\d,]+(?:\.\d{1,2})?|[\d,]+(?:\.\d{1,2})?\s*บาท/.test(text));
      const match = fallback?.match(/฿\s*[\d,]+(?:\.\d{1,2})?|[\d,]+(?:\.\d{1,2})?\s*บาท/);
      if (match) price = clean(match[0]).replace(/\s+/g, "").replace(/\s*บาท$/, "");
    }

    // Prefer the main product image (largest visible product image on S3); keep fallback URLs.
    const scoredImages = [];
    const seenUrls = new Set();
    const imgElements = document.querySelectorAll("main img, [class*='product'] img, [class*='Product'] img");
    for (const img of imgElements) {
      if (!visible(img)) continue;
      const candidate = clean(img.currentSrc || img.src || img.getAttribute("data-src") || "");
      if (!candidate || !/^https?:/i.test(candidate) || seenUrls.has(candidate)) continue;
      const rect = img.getBoundingClientRect();
      if (rect.width < 55 || rect.height < 55) continue;
      seenUrls.add(candidate);
      const isS3 = /ihcupload-bkk\.s3\.ap-southeast-7\.amazonaws\.com/i.test(candidate);
      const isLarge = rect.width >= 160 && rect.height >= 160;
      const nearTopBonus = rect.top >= 0 && rect.top <= 750 ? 200 : 0;
      const score = (isS3 ? 1000 : 0) + (isLarge ? 500 : 0) + nearTopBonus + Math.min(rect.width, 600);
      scoredImages.push({ url: candidate, score });
    }
    scoredImages.sort((a, b) => b.score - a.score);
    const ogMeta = document.querySelector("meta[property='og:image']");
    const ogUrl = clean(ogMeta?.content || "");
    if (ogUrl && /^https?:/i.test(ogUrl) && !seenUrls.has(ogUrl)) {
      scoredImages.push({ url: ogUrl, score: 100 });
    }
    const imageUrls = scoredImages.map((item) => item.url);
    const imageUrl = imageUrls[0] || "";

    let sku = "";
    const skuSelectors = [
      "[itemprop='sku']",
      "meta[property*='sku' i]",
      "meta[name*='sku' i]"
    ];
    for (const sel of skuSelectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const val = clean(el.content || el.getAttribute("content") || el.innerText || el.textContent || "");
      if (val) {
        sku = val.replace(/^รหัสสินค้า\s*:?\s*/i, "").trim();
        if (sku) break;
      }
    }
    if (!sku) {
      const textElements = [...document.querySelectorAll("main *, [class*='product'] *, [class*='Product'] *, body *")]
        .filter((el) => el.children.length === 0 && visible(el));
      for (const el of textElements) {
        const txt = clean(el.innerText || el.textContent || "");
        const m1 = txt.match(/รหัสสินค้า\s*:?\s*([A-Za-z0-9_./-]+)/i);
        if (m1?.[1]) {
          sku = m1[1].trim();
          break;
        }
        const m2 = txt.match(/\b(SKU-[A-Za-z0-9_-]+)\b/i);
        if (m2?.[1]) {
          sku = m2[1].trim();
          break;
        }
      }
    }
    if (!sku) {
      const fullBodyText = document.body?.innerText || "";
      const bodyMatch = fullBodyText.match(/รหัสสินค้า\s*:?\s*([A-Za-z0-9_./-]+)/i) ||
        fullBodyText.match(/\b(SKU-[A-Za-z0-9_-]+)\b/i);
      if (bodyMatch?.[1]) {
        sku = bodyMatch[1].trim();
      }
    }

    return { title, sku, price, url: location.href.split("#")[0], imageUrl, imageUrls };
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (!ok) throw new Error("คัดลอกข้อความไม่สำเร็จ");
    }
  }

  async function fetchImageBlob(url) {
    if (!url) throw new Error("ไม่พบรูปสินค้าหลัก");
    const result = await chrome.runtime.sendMessage({ type: "FETCH_PRODUCT_IMAGE", url });
    if (!result?.dataUrl) throw new Error(result?.error || "ดึงรูปสินค้าไม่สำเร็จ");
    const blob = await (await fetch(result.dataUrl)).blob();
    if (!blob.type.startsWith("image/")) throw new Error("ไฟล์ที่พบไม่ใช่รูปภาพ");
    if (blob.type === "image/png") return blob;
    // Convert formats such as WebP/JPEG to PNG for clipboard compatibility.
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error("แปลงรูปไม่สำเร็จ")), "image/png"));
  }

  function parsePriceNumber(priceStr) {
    const cleaned = String(priceStr || "").replace(/[^0-9.]/g, "");
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? num : NaN;
  }

  function isCaseProduct(product) {
    const title = (product?.title || "").trim();
    if (!title) return false;
    // ถ้าเป็นพัดลมเคสโดยเฉพาะ ไม่ใช่ตัวเคส
    if (/^FAN\s*\(/i.test(title) || /^(?:พัดลมเคส|FAN\s+CASE)/i.test(title)) {
      return false;
    }
    // รูปแบบมาตรฐานของ iHAVECPU: CASE (เคส) ..., CASE ..., เคส ...
    if (/^(?:CASE|เคส)\b/i.test(title) || /\(เคส\)/i.test(title)) {
      return true;
    }
    if (/\b(?:COMPUTER\s*CASE|PC\s*CASE|ITX\s*CASE|ATX\s*CASE|CHASSIS)\b/i.test(title)) {
      return true;
    }
    try {
      const breadcrumb = (document.querySelector("nav, [class*='breadcrumb']")?.innerText || "").trim();
      if (/(?:^|\s|>|\/)(?:CASE|เคส)(?:$|\s|>|\/)/i.test(breadcrumb) && !/พัดลม/i.test(breadcrumb)) {
        return true;
      }
    } catch {}
    return false;
  }

  function formatProductText(product) {
    const lines = [product.title];
    if (product.sku) {
      lines.push(`รหัสสินค้า: ${product.sku.replace(/^รหัสสินค้า\s*:?\s*/i, "")}`);
    }
    lines.push(product.price);
    const base = lines.filter(Boolean).join("\n");

    const numericPrice = parsePriceNumber(product.price);
    let result = base;
    const isCase = isCaseProduct(product);
    // เคส (CASE) ไม่ต้องบวกค่าส่ง 50 บาท แม้ราคาต่ำกว่า 5,000 บาท
    if (!isCase && Number.isFinite(numericPrice) && numericPrice > 0 && numericPrice < 5000) {
      const total = numericPrice + 50;
      const hasComma = String(product.price || "").includes(",");
      const totalStr = Number.isInteger(total)
        ? (hasComma ? total.toLocaleString("en-US") : String(total))
        : (hasComma ? total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : total.toFixed(2));
      result = `${base}\n\n+50.- ค่าส่ง\n\n= ${totalStr}.-`;
    }

    const linkUrl = product.url || location.href.split("#")[0];
    return linkUrl ? `${result}\n\nลิงก์สินค้า: ${linkUrl}` : result;
  }

  function formatAddProductText(product) {
    const numericPrice = parsePriceNumber(product.price);
    let pricePart = String(product.price || "").replace(/^[฿+\s]+/, "").replace(/\s*บาท$/, "").trim();
    if (Number.isFinite(numericPrice) && numericPrice > 0) {
      pricePart = Number.isInteger(numericPrice)
        ? numericPrice.toLocaleString("en-US")
        : numericPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return `+${pricePart} ${(product.title || "").trim()}`;
  }

  function extractDIYParts() {
    const parts = [];
    const rows = [...document.querySelectorAll(".diy-product-item, .diy-item, [class*='diy-item'], [class*='part-row'], [class*='spec-item'], tr")];
    for (const row of rows) {
      const text = (row.innerText || "").trim();
      if (!text || text.length < 8) continue;
      const priceMatch = text.match(/[฿B]\s*([\d,]+)/);
      if (!priceMatch) continue;
      const price = parseFloat(priceMatch[1].replace(/,/g, "")) || 0;
      const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
      const title = lines.find(l => l.length >= 8 && !/^\d+$/.test(l) && !/[฿B]/.test(l) && !/^(CPU|VGA|RAM|SSD|PSU|CASE|MAINBOARD|ลบ|เปลี่ยน|เพิ่ม|ยอดรวม|ชิ้น)$/i.test(l));
      if (title && price > 0) {
        if (!parts.some(p => p.title === title)) {
          parts.push({ title, price });
        }
      }
    }
    return parts;
  }

  function extractDIYPrice() {
    const labels = [...document.querySelectorAll("body *")]
      .filter((el) => el.children.length === 0 && /ยอดรวมสุทธิ\s*:?\s*/.test(el.innerText || ""));
    for (const label of labels) {
      const row = label.parentElement;
      const match = (row?.innerText || "").match(/ยอดรวมสุทธิ\s*:?\s*฿?\s*([\d,]+(?:\.\d{1,2})?)/);
      if (match) return `฿${match[1]}`;
    }
    return "";
  }

  function formatDIYText(price) {
    return `ลิงก์สินค้า: ${location.href.split("#")[0]}\n${price}`;
  }

  async function sendDIYTextToZaapi(text) {
    const result = await chrome.runtime.sendMessage({ type: "PREPARE_ZAAPI_TEXT", text });
    if (!result?.ok) throw new Error(result?.error || "ใส่ราคาและลิงก์ใน Zaapi ไม่สำเร็จ");
    showToast("ใส่ราคาและลิงก์สเป็ค DIY ในช่องแชตแล้ว — ไม่ได้แนบรูปและยังไม่ส่ง");
  }

  async function calculateAdmetaAndSendToZaapi() {
    let result;
    try {
      result = await chrome.runtime.sendMessage({
        type: "PREPARE_ADMETA_ZAAPI"
      });
    } catch (error) {
      if (/extension context invalidated/i.test(error.message || "")) {
        throw new Error("ส่วนขยายเพิ่งอัปเดต กรุณาลองคำนวณอีกครั้ง");
      }
      throw error;
    }
    if (!result?.ok) throw new Error(result?.error || "คำนวณสเป็คใน AdMeta แล้วใส่ข้อความใน Zaapi ไม่สำเร็จ");
    const specNumber = result.specNumber ? ` (${result.specNumber})` : "";
    const resetStatus = result.resetError ? ` แต่รีเซ็ต AdMeta ไม่สำเร็จ: ${result.resetError}` : " และรีเซ็ต AdMeta แล้ว";
    showToast(`คำนวณสเป็คใน AdMeta${specNumber} ใส่ข้อความใน Zaapi${resetStatus} — ยังไม่ส่ง`);
  }

  async function openPromoSetInAdmeta(product) {
    const setName = product.title.trim();
    const promoMatch = setName.match(/(?:^|[\s_(\[])((?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z0-9]*-[A-Z0-9-]+)/i)?.[1] ||
      setName.match(/^[A-Z0-9]+(?:-[A-Z0-9]+)+/i)?.[0];
    const promoCode = promoMatch ? promoMatch.trim() : "";
    if (!promoCode) {
      throw new Error("หาไม่พบรหัสเซ็ตโปรบนหน้าสินค้า");
    }
    const result = await chrome.runtime.sendMessage({
      type: "OPEN_PROMO_SET_FOR_UPGRADE",
      searchTerm: promoCode
    });
    if (!result?.ok) throw new Error(result?.error || "เปิดเซ็ตโปรใน AdMeta ไม่สำเร็จ");
    showToast(`ค้นหาและเลือกเซ็ต ${promoCode} ใน AdMeta แล้ว — เลือกชิ้นส่วนเพื่ออัปเกรดและคำนวณราคาได้เลย`);
  }

  async function searchSpecInAdmeta(rawQuery) {
    const cleaned = clean(rawQuery);
    if (!cleaned) {
      showToast("กรุณาพิมพ์คำค้นหางบหรือสเป็คก่อนกด Enter", true);
      return;
    }
    const normalizedQuery = cleaned.replace(/^เซ็ตคอม(?:พิวเตอร์)?\s+(?=งบ|\d)/i, "").trim() || cleaned;
    const result = await chrome.runtime.sendMessage({
      type: "SEARCH_ADMETA_SPEC",
      searchTerm: normalizedQuery
    });
    if (!result?.ok) throw new Error(result?.error || "ค้นหาสเป็คใน AdMeta ไม่สำเร็จ");
    showToast(
      result.loadedFromHistory
        ? `เปิดประวัติและโหลดสเปก "${result.searchTerm || normalizedQuery}" ในหน้า AdMeta แล้ว`
        : `ค้นหา "${normalizedQuery}" ในหน้า AdMeta แล้ว`
    );
  }

  async function fillZaapi(product) {
    const formattedText = formatProductText(product);
    const numericPrice = parsePriceNumber(product.price);
    const isCase = isCaseProduct(product);
    const hasShipping50 = !isCase && Number.isFinite(numericPrice) && numericPrice > 0 && numericPrice < 5000;
    const result = await chrome.runtime.sendMessage({
      type: "PREPARE_ZAAPI_PRODUCT",
      text: formattedText,
      imageUrl: product.imageUrl,
      imageUrls: product.imageUrls || (product.imageUrl ? [product.imageUrl] : []),
      allowTextOnlyFallback: true,
      fileName: `${(product.title || "ihavecpu-product").replace(/[\\/:*?"<>|]/g, "_").slice(0, 80)}.png`
    });
    if (!result?.ok) throw new Error(result?.error || "ใส่ข้อความใน Zaapi ไม่สำเร็จ");
    showToast(
      hasShipping50
        ? "ใส่ข้อความ (+50.- ค่าส่ง) และแนบรูปในแชตแล้ว ตรวจสอบแล้วกดส่งเองได้เลย (ยังไม่ส่ง)"
        : "ใส่ข้อความและแนบรูปในแชตแล้ว ตรวจสอบแล้วกดส่งเองได้เลย (ยังไม่ส่ง)"
    );
  }

  async function downloadImage(product) {
    const blob = await fetchImageBlob(product.imageUrl);
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = (product.title || "ihavecpu-product").replace(/[\\/:*?"<>|]/g, "_").slice(0, 80) + ".png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 3000);
  }

  function showToast(message, isError = false) {
    let toast = document.getElementById("ihavecpu-copy-toast");
    if (location.hostname === "app.zaapi.com") {
      if (!toast) {
        toast = document.createElement("div");
        toast.id = "ihavecpu-copy-toast";
        document.body.appendChild(toast);
      }
      Object.assign(toast.style, {
        position: "fixed",
        right: "18px",
        bottom: "82px",
        zIndex: "2147483647",
        width: "14px",
        height: "14px",
        padding: "0",
        borderRadius: "50%",
        background: isError ? "#ef4444" : "#22c55e",
        boxShadow: isError
          ? "0 0 0 4px rgba(239, 68, 68, 0.28), 0 2px 8px rgba(0,0,0,.3)"
          : "0 0 0 4px rgba(34, 197, 94, 0.28), 0 2px 8px rgba(0,0,0,.3)",
        pointerEvents: "none",
        transition: "transform 0.18s ease, opacity 0.18s ease",
        transform: "scale(1)",
        opacity: "1",
        display: "block"
      });
      toast.textContent = "";
      toast.title = message || "";
      clearTimeout(toast.__hideTimer);
      clearTimeout(toast.__fadeTimer);
      toast.__hideTimer = setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "scale(0.6)";
        toast.__fadeTimer = setTimeout(() => { toast.style.display = "none"; }, 180);
      }, 1500);
      return;
    }

    if (!toast) {
      toast = document.createElement("div");
      toast.id = "ihavecpu-copy-toast";
      Object.assign(toast.style, {
        position: "fixed", right: "18px", bottom: "82px", zIndex: "2147483647",
        maxWidth: "360px", padding: "12px 16px", borderRadius: "10px",
        boxShadow: "0 4px 18px rgba(0,0,0,.22)", font: "14px/1.5 Arial,Tahoma,sans-serif",
        color: "#fff"
      });
      document.body.appendChild(toast);
    }
    toast.style.background = isError ? "#a61b1b" : "#176b3a";
    toast.textContent = message;
    toast.style.display = "block";
    clearTimeout(toast.__hideTimer);
    toast.__hideTimer = setTimeout(() => { toast.style.display = "none"; }, 4200);
  }

  const PENDING_ACTION_STORAGE_KEY = "ihavecpu_pending_action";

  function waitForProductExtract(timeoutMs = 5000) {
    const immediate = extract();
    if (immediate.title && immediate.price) return Promise.resolve(immediate);
    return new Promise((resolve) => {
      const startedAt = Date.now();
      const timer = setInterval(() => {
        const current = extract();
        if (current.title && current.price) {
          clearInterval(timer);
          resolve(current);
        } else if (Date.now() - startedAt >= timeoutMs) {
          clearInterval(timer);
          resolve(current);
        }
      }, 250);
    });
  }

  function waitForDIYPrice(timeoutMs = 5000) {
    const immediate = extractDIYPrice();
    if (immediate) return Promise.resolve(immediate);
    return new Promise((resolve) => {
      const startedAt = Date.now();
      const timer = setInterval(() => {
        const current = extractDIYPrice();
        if (current) {
          clearInterval(timer);
          resolve(current);
        } else if (Date.now() - startedAt >= timeoutMs) {
          clearInterval(timer);
          resolve("");
        }
      }, 250);
    });
  }

  async function triggerPageResetAndContinue(kind) {
    try {
      sessionStorage.setItem(
        PENDING_ACTION_STORAGE_KEY,
        JSON.stringify({ kind, timestamp: Date.now() })
      );
    } catch {
      // Ignore storage error
    }
    showToast("พบข้อขัดข้อง กำลังรีเซ็ตหน้าเว็บทั้ง 3 อัตโนมัติแล้วทำต่อจนได้ผลลัพธ์...", false);
    try {
      await chrome.runtime.sendMessage({ type: "RESET_ALL_PAGES_ONLY", excludeSender: true });
    } catch {
      // Extension context may be invalidated; reloading this page will restore it
    }
    setTimeout(() => {
      location.reload();
    }, 300);
  }

  let currentPlatformMode = "zaapi";

  function isComputerSetProduct(title) {
    const t = (title || "").trim();
    if (/(?:^|[\s_(\[])(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z0-9]*-[A-Z0-9-]+/i.test(t)) {
      return true;
    }
    if (/^[A-Z]{2,8}\d{2}-[A-Z0-9]+-\d+/i.test(t)) {
      return true;
    }
    if (/(?:เซ็ตคอม|คอมเซ็ต|ชุดคอมประกอบ|คอมประกอบ|PC\s*SET|COMPUTER\s*SET)/i.test(t)) {
      return true;
    }
    const breadcrumbText = (document.querySelector("nav, [class*='breadcrumb']")?.innerText || "").trim();
    if (/(?:จัดสเปคคอม|คอมพิวเตอร์เซ็ต|เซ็ตคอม|คอมเซ็ต|computer\s*set)/i.test(breadcrumbText)) {
      return true;
    }
    return false;
  }

  async function openPlatformCalculator(payload) {
    let result;
    try {
      result = await chrome.runtime.sendMessage({
        type: "OPEN_PLATFORM_CALCULATOR",
        ...payload
      });
    } catch (error) {
      if (/extension context invalidated/i.test(error.message || "")) {
        throw new Error("ส่วนขยายเพิ่งอัปเดต กรุณาลองคำนวณราคาสินค้าแพลตฟอร์มอีกครั้ง");
      }
      throw error;
    }
    if (!result?.ok) {
      throw new Error(result?.error || "เปิดหน้าคำนวณราคาสินค้าแพลตฟอร์มไม่สำเร็จ");
    }
    return result;
  }

  async function calculateAdmetaAndCopyOnly() {
    let result;
    try {
      result = await chrome.runtime.sendMessage({
        type: "PREPARE_ADMETA_COPY_ONLY"
      });
    } catch (error) {
      if (/extension context invalidated/i.test(error.message || "")) {
        throw new Error("ส่วนขยายเพิ่งอัปเดต กรุณาลองคำนวณอีกครั้ง");
      }
      throw error;
    }
    if (!result?.ok || !result.text) {
      throw new Error(result?.error || "คำนวณสเป็คใน AdMeta ไม่สำเร็จ");
    }
    await copyText(result.text);
    const specNumber = result.specNumber ? ` (${result.specNumber})` : "";
    showToast(`คำนวณสเป็คใน AdMeta${specNumber} และคัดลอกข้อความแล้ว (โหมดแพลตฟอร์ม)`);
  }

  async function doCopy(kind = "both", isAutoRetry = false) {
    try {
      if (kind === "sale-order-diy") {
        const parts = extractDIYParts();
        const priceStr = extractDIYPrice();
        const totalPrice = parseFloat((priceStr || "0").replace(/[^\d.]/g, "")) || 0;
        const result = await chrome.runtime.sendMessage({
          type: "OPEN_SALE_ORDER_WITH_DIY_DATA",
          data: { parts, totalPrice }
        });
        if (!result?.ok) throw new Error(result?.error || "ส่งข้อมูล DIY ไปยังหน้าขายหน้าร้านไม่สำเร็จ");
        showToast("ส่งสเปก DIY ลงเครื่องลูกค้าหน้าร้านแล้ว กรุณาตรวจสอบข้อมูล");
        return;
      }

      if (kind === "diy-admeta-zaapi") {
        await calculateAdmetaAndSendToZaapi();
        return;
      }

      if (kind === "platform-diy-admeta") {
        await calculateAdmetaAndCopyOnly();
        return;
      }

      if (kind === "platform-calc-diy" || kind === "platform-calc-diy-reset") {
        if (!/^https:\/\/(www\.)?ihavecpu\.com\/diy\/share\/[^/]+/i.test(location.href)) {
          throw new Error("กรุณาเปิดหน้าแชร์สเป็ค DIY ก่อนคำนวณราคาสินค้าแพลตฟอร์ม");
        }
        const diyUrl = location.href.split("#")[0];
        const resetFirst = kind === "platform-calc-diy-reset";
        await copyText(diyUrl);
        await openPlatformCalculator({ kind: "diy", diyUrl, resetFirst });
        showToast(
          resetFirst
            ? "รีเซ็ตรายการเก่าและวางลิงก์ DIY ในหน้าคำนวณราคาแพลตฟอร์มแล้ว"
            : "คัดลอกลิงก์ DIY และเปิดหน้าคำนวณราคาแพลตฟอร์มแล้ว"
        );
        return;
      }

      if (kind === "promo-admeta-upgrade") {
        const product = await waitForProductExtract(isAutoRetry ? 8000 : 4000);
        await openPromoSetInAdmeta(product);
        return;
      }

      if (kind === "diy-zaapi" || kind === "platform-diy-text") {
        const price = await waitForDIYPrice(isAutoRetry ? 8000 : 4000);
        if (!price || !/^https:\/\/(www\.)?ihavecpu\.com\/diy\/share\/[^/]+/i.test(location.href)) {
          throw new Error("หาไม่พบยอดรวมของสเป็ค DIY กรุณาเปิดหน้าสเป็คที่แชร์แล้วลองอีกครั้ง");
        }
        if (kind === "platform-diy-text") {
          await copyText(formatDIYText(price));
          showToast("คัดลอกลิงก์และราคาสเป็ค DIY แล้ว (โหมดแพลตฟอร์ม)");
        } else {
          await sendDIYTextToZaapi(formatDIYText(price));
        }
        return;
      }

      const product = await waitForProductExtract(isAutoRetry ? 8000 : 4000);
      if (!product.title || !product.price) {
        throw new Error("หาไม่พบชื่อสินค้าหรือราคา กรุณาเปิดหน้ารายละเอียดสินค้าแล้วลองอีกครั้ง");
      }

      if (kind === "text") {
        await copyText(formatAddProductText(product));
        showToast("คัดลอกข้อความเพื่อเพิ่มสินค้าแล้ว");
      } else if (kind === "platform-calc-product" || kind === "platform-calc-product-reset" || kind === "platform-product") {
        const resetFirst = kind === "platform-calc-product-reset";
        await copyText(product.title);
        const itemKind = isComputerSetProduct(product.title) ? "comset" : "normal";
        await openPlatformCalculator({ kind: itemKind, title: product.title, resetFirst });
        if (resetFirst) {
          showToast(
            itemKind === "comset"
              ? "รีเซ็ตรายการเก่าและเพิ่มคอมเซ็ตในหน้าคำนวณราคาแพลตฟอร์มแล้ว"
              : "รีเซ็ตรายการเก่าและเพิ่มสินค้าปกติในหน้าคำนวณราคาแพลตฟอร์มแล้ว"
          );
        } else {
          showToast(
            itemKind === "comset"
              ? "คัดลอกชื่อเซ็ตคอมและเพิ่มคอมเซ็ตในหน้าคำนวณราคาแพลตฟอร์มแล้ว"
              : "คัดลอกชื่อสินค้าและเพิ่มสินค้าปกติในหน้าคำนวณราคาแพลตฟอร์มแล้ว"
          );
        }
      } else if (kind === "zaapi") {
        await fillZaapi(product);
      } else {
        await copyText(formatProductText(product));
        showToast("คัดลอกข้อความสินค้าแล้ว");
      }
    } catch (error) {
      const msg = error?.message || "";
      const isContextInvalidated = /extension context invalidated|ส่วนขยายเพิ่งอัปเดต/i.test(msg);
      const isDomMissing = /หาไม่พบชื่อสินค้า|หาไม่พบยอดรวม|หาไม่พบรหัสเซ็ตโปร|ไม่พบรูปสินค้า/i.test(msg);
      if (!isAutoRetry && (isContextInvalidated || isDomMissing)) {
        await triggerPageResetAndContinue(kind);
        return;
      }
      showToast(msg || "เกิดข้อผิดพลาด กรุณาลองอีกครั้ง", true);
    }
  }

  function showUpdateNotice() {
    // ผู้ใช้ต้องการให้อัปเดตอัตโนมัติเบื้องหลัง ไม่ต้องแสดงกล่องแจ้งเตือนขึ้นมาบนหน้าเว็บอีกต่อไป
    document.getElementById("ihavecpu-update-notice")?.remove();
  }

  function buildActionsHtml(isDIYShare, hasProduct, isPromoSet, platformMode) {
    const isPlatform = platformMode === "platform";
    if (isDIYShare) {
      return isPlatform
        ? '<button data-action="platform-calc-diy">คำนวณราคาสินค้าแพลตฟอร์ม</button><button class="secondary" data-action="platform-calc-diy-reset">คำนวณพร้อมรีเซ็ตรายการเก่าออก</button>'
        : '<button data-action="sale-order-diy" style="background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-weight:700;">ลงเครื่องลูกค้าหน้าร้าน (จัดสเปกเอง)</button><button data-action="diy-admeta-zaapi">คำนวณใน AdMeta แล้วใส่ข้อความใน Zaapi</button><button class="secondary" data-action="diy-zaapi">ใส่เฉพาะลิงก์ + ราคาใน Zaapi (ไม่ส่ง)</button>';
    }
    if (!hasProduct) return "";
    const promoBtn = isPromoSet ? '<button data-action="promo-admeta-upgrade">เปิดเซ็ตโปรใน AdMeta เพื่ออัปเกรด/คำนวณราคา</button>' : "";
    return isPlatform
      ? `${promoBtn}<button data-action="platform-calc-product">คำนวณราคาสินค้าแพลตฟอร์ม</button><button class="secondary" data-action="platform-calc-product-reset">คำนวณพร้อมรีเซ็ตรายการเก่าออก</button>`
      : `${promoBtn}<button data-action="zaapi">เตรียมข้อความ + รูปใน Zaapi (ไม่ส่ง)</button><button class="secondary" data-action="text">คัดลอกเพื่อเพิ่มสินค้า</button>`;
  }

  function isSingleProductDetailPage(extracted) {
    if (!/^\/product\/[^/?#]+/i.test(location.pathname)) return false;
    if (/^\/product\/(?:search|category|categories|brand|brands|tag|tags|list|all|promotion|promotions|compare)(?:\/|$)/i.test(location.pathname)) {
      return false;
    }
    if (/[?&](?:search|q|keyword|page|sort)=/i.test(location.search || "")) {
      return false;
    }
    const bodyText = document.body?.innerText || "";
    if (/การค้นหา\s*["“].*?["”][\s\S]{0,120}จำนวน\s*[\d,]+\s*รายการ/.test(bodyText)) {
      return false;
    }
    const hasSkuLabel = /รหัสสินค้า\s*:?\s*[A-Za-z0-9_./-]+/i.test(bodyText);
    const hasBuyAction = /เพิ่มในตะกร้า|ซื้อเลย|สินค้าหมด|หยิบใส่ตะกร้า/.test(bodyText);
    return Boolean(extracted.title && extracted.price && (hasSkuLabel || hasBuyAction));
  }

  function applyPlatformThemeToWrap(wrap, launcher, platformMode) {
    const isPlatform = platformMode === "platform";
    if (wrap) {
      wrap.dataset.platformMode = isPlatform ? "platform" : "zaapi";
      const titleEl = wrap.querySelector(".ihc-panel-title");
      if (titleEl) {
        titleEl.textContent = isPlatform ? "iHAVECPU • โหมดแพลตฟอร์ม" : "iHAVECPU • เครื่องมือสินค้า";
      }
      const switchBtn = wrap.querySelector('button[data-panel-action="switch-platform"]');
      if (switchBtn) {
        switchBtn.title = isPlatform
          ? "สลับกลับเป็น โหมด Zaapi (สีแดง)"
          : "สลับเป็น โหมดแพลตฟอร์ม (ธีมสีส้ม — คัดลอกอย่างเดียว)";
      }
    }
    if (launcher) {
      launcher.dataset.platformMode = isPlatform ? "platform" : "zaapi";
      launcher.textContent = isPlatform ? "เปิด iHAVECPU (แพลตฟอร์ม)" : "เปิด iHAVECPU";
    }
  }

  function addButton() {
    const isDIYShare = /^https:\/\/(www\.)?ihavecpu\.com\/diy\/share\/[^/]+/i.test(location.href);
    const isIhavecpuSite = /^https:\/\/(www\.)?ihavecpu\.com\//i.test(location.href) && !isDIYShare;
    const existingWrap = document.getElementById(BUTTON_ID);
    const existingLauncher = document.getElementById(`${BUTTON_ID}-launcher`);
    if (!isDIYShare && !isIhavecpuSite) {
      existingWrap?.remove();
      existingLauncher?.remove();
      return;
    }

    const extracted = isIhavecpuSite ? extract() : { title: "", price: "", sku: "" };
    const hasProduct = isIhavecpuSite && isSingleProductDetailPage(extracted);
    const productTitle = extracted.title;
    const isPromoSet = /(?:^|[\s_(\[])(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z0-9]*-[A-Z0-9-]+/i.test(productTitle);
    const actions = buildActionsHtml(isDIYShare, hasProduct, isPromoSet, currentPlatformMode);

    if (existingWrap) {
      applyPlatformThemeToWrap(existingWrap, existingLauncher, currentPlatformMode);
      const body = existingWrap.querySelector(".ihc-panel-body");
      if (body && body.innerHTML !== actions) body.innerHTML = actions;
      return;
    }

    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = `
        #${BUTTON_ID} { position:fixed; right:18px; bottom:18px; z-index:2147483646;
          width:max-content; max-width:calc(100vw - 24px); border-radius:13px;
          background:#fff; box-shadow:0 3px 18px rgba(0,0,0,.22); border:1px solid #e3e3e3;
          font:13px Arial,Tahoma,sans-serif; overflow:hidden; transition:border-color .18s ease; }
        #${BUTTON_ID} .ihc-panel-header { display:flex; align-items:center; justify-content:space-between;
          gap:10px; padding:8px 10px; border-bottom:1px solid #eee; cursor:move; user-select:none;
          font-weight:700; color:#333; transition:background .18s ease, color .18s ease; }
        #${BUTTON_ID} .ihc-panel-controls { display:flex; align-items:center; gap:5px; }
        #${BUTTON_ID} .ihc-panel-controls button { padding:4px 8px; color:#333; background:#f0f1f3;
          display:inline-flex; align-items:center; justify-content:center; min-height:24px; }
        #${BUTTON_ID} .ihc-panel-controls button[data-panel-action="switch-platform"] {
          padding:4px 7px; color:#c2410c; background:#ffedd5; border:1px solid #fed7aa; }
        #${BUTTON_ID} .ihc-panel-search { display:flex; gap:6px; padding:10px; }
        #${BUTTON_ID} .ihc-admeta-search-input { flex:1; min-width:210px; padding:8px 10px;
          border:1px solid #d0d5dd; border-radius:7px; font:13px Arial,Tahoma,sans-serif; color:#222; outline:none; }
        #${BUTTON_ID} .ihc-admeta-search-input:focus { border-color:#d71920; box-shadow:0 0 0 2px rgba(215,25,32,.15); }
        #${BUTTON_ID} .ihc-panel-body { display:flex; flex-direction:column; gap:7px; padding:0 10px 10px 10px; }
        #${BUTTON_ID} .ihc-panel-body:empty { display:none; }
        #${BUTTON_ID}[data-collapsed="true"] .ihc-panel-search,
        #${BUTTON_ID}[data-collapsed="true"] .ihc-panel-body { display:none; }
        #${BUTTON_ID} button { border:0; border-radius:6px; padding:6px 10px; cursor:pointer;
          font-size:12px; font-weight:700; color:#fff; background:#d71920; white-space:nowrap; transition:background .18s ease; }
        #${BUTTON_ID} button.secondary { color:#333; background:#f0f1f3; }
        #${BUTTON_ID} button:hover { filter:brightness(.95); }
        #${BUTTON_ID}[data-platform-mode="platform"] { border-color:#fdba74; box-shadow:0 4px 20px rgba(234,88,12,.22); }
        #${BUTTON_ID}[data-platform-mode="platform"] .ihc-panel-header { background:#fff7ed; border-bottom-color:#fed7aa; color:#c2410c; }
        #${BUTTON_ID}[data-platform-mode="platform"] button { background:#ea580c; color:#fff; }
        #${BUTTON_ID}[data-platform-mode="platform"] button.secondary { background:#ffedd5; color:#9a3412; }
        #${BUTTON_ID}[data-platform-mode="platform"] .ihc-panel-controls button { background:#ffedd5; color:#9a3412; }
        #${BUTTON_ID}[data-platform-mode="platform"] .ihc-panel-controls button[data-panel-action="switch-platform"] {
          background:#ea580c; color:#fff; border-color:#ea580c; }
        #${BUTTON_ID}[data-platform-mode="platform"] .ihc-admeta-search-input:focus {
          border-color:#ea580c; box-shadow:0 0 0 2px rgba(234,88,12,.18); }
        #${BUTTON_ID}-launcher { position:fixed; right:18px; bottom:18px; z-index:2147483646;
          border:0; border-radius:16px; padding:6px 11px; background:#d71920; color:#fff;
          box-shadow:0 3px 14px rgba(0,0,0,.22); font:700 11.5px Arial,Tahoma,sans-serif; cursor:pointer; }
        #${BUTTON_ID}-launcher[data-platform-mode="platform"] { background:#ea580c; }
      `;
      document.documentElement.appendChild(style);
    }
    const wrap = document.createElement("div");
    wrap.id = BUTTON_ID;
    wrap.innerHTML = `<div class="ihc-panel-header"><span class="ihc-panel-title">iHAVECPU • เครื่องมือสินค้า</span><span class="ihc-panel-controls"><button type="button" data-panel-action="switch-platform" aria-label="สลับโหมด Zaapi / แพลตฟอร์ม" title="สลับเป็น โหมดแพลตฟอร์ม (ธีมสีส้ม — คัดลอกอย่างเดียว)"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:block;pointer-events:none;"><path d="M21 12a9 9 0 0 0-15.36-6.36L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 15.36 6.36L21 16"/><path d="M16 16h5v5"/></svg></button><button type="button" data-panel-action="collapse" aria-label="ย่อหน้าต่าง">−</button><button type="button" data-panel-action="hide" aria-label="ซ่อนหน้าต่าง">×</button></span></div><div class="ihc-panel-search"><input type="text" class="ihc-admeta-search-input" placeholder="ค้นหางบ/สเป็คใน AdMeta (เช่น งบ 20000 รวมจอ)" aria-label="ค้นหางบหรือสเป็คใน AdMeta" /><button type="button" data-panel-search="submit">ค้นหา</button></div><div class="ihc-panel-body">${actions}</div>`;
    const searchInputEl = wrap.querySelector(".ihc-admeta-search-input");
    if (searchInputEl) {
      searchInputEl.addEventListener("keydown", async (event) => {
        event.stopPropagation();
        if (event.key === "Enter") {
          event.preventDefault();
          try {
            await searchSpecInAdmeta(searchInputEl.value);
          } catch (error) {
            showToast(error.message || "ค้นหาสเป็คใน AdMeta ไม่สำเร็จ", true);
          }
        }
      });
    }
    wrap.addEventListener("click", async (event) => {
      const searchBtn = event.target.closest("button[data-panel-search]");
      if (searchBtn) {
        try {
          await searchSpecInAdmeta(searchInputEl?.value || "");
        } catch (error) {
          showToast(error.message || "ค้นหาสเป็คใน AdMeta ไม่สำเร็จ", true);
        }
        return;
      }
      const panelAction = event.target.closest("button[data-panel-action]");
      if (panelAction) {
        if (panelAction.dataset.panelAction === "switch-platform") {
          currentPlatformMode = currentPlatformMode === "platform" ? "zaapi" : "platform";
          lastPageKey = "";
          addButton();
          chrome.storage.local.set({ platformMode: currentPlatformMode }).catch(() => {});
          showToast(
            currentPlatformMode === "platform"
              ? "เปลี่ยนเป็น โหมดแพลตฟอร์ม (ธีมสีส้ม — คัดลอกอย่างเดียว)"
              : "เปลี่ยนเป็น โหมด Zaapi (ธีมสีแดง)"
          );
          return;
        }
        if (panelAction.dataset.panelAction === "collapse") {
          const collapsed = wrap.dataset.collapsed !== "true";
          wrap.dataset.collapsed = String(collapsed);
          panelAction.textContent = collapsed ? "+" : "−";
          panelAction.setAttribute("aria-label", collapsed ? "ขยายหน้าต่าง" : "ย่อหน้าต่าง");
          chrome.storage.local.set({ panelCollapsed: collapsed }).catch((error) =>
            showToast(`บันทึกสถานะหน้าต่างไม่สำเร็จ: ${error.message}`, true)
          );
        } else {
          wrap.style.display = "none";
          launcher.style.display = "block";
          chrome.storage.local.set({ panelHidden: true }).catch((error) =>
            showToast(`บันทึกสถานะหน้าต่างไม่สำเร็จ: ${error.message}`, true)
          );
        }
        return;
      }
      const button = event.target.closest("button[data-action]");
      if (!button) return;
      await doCopy(button.dataset.action);
    });
    document.body.appendChild(wrap);
    const launcher = document.createElement("button");
    launcher.id = `${BUTTON_ID}-launcher`;
    launcher.type = "button";
    launcher.textContent = "เปิด iHAVECPU";
    launcher.style.display = "none";
    launcher.addEventListener("click", () => {
      wrap.style.display = "block";
      launcher.style.display = "none";
      chrome.storage.local.set({ panelHidden: false }).catch((error) =>
        showToast(`บันทึกสถานะหน้าต่างไม่สำเร็จ: ${error.message}`, true)
      );
    });
    document.body.appendChild(launcher);
    applyPlatformThemeToWrap(wrap, launcher, currentPlatformMode);

    let drag = null;
    const header = wrap.querySelector(".ihc-panel-header");
    header.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button")) return;
      const rect = wrap.getBoundingClientRect();
      drag = { pointerId: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
      wrap.style.left = `${rect.left}px`;
      wrap.style.top = `${rect.top}px`;
      wrap.style.right = "auto";
      wrap.style.bottom = "auto";
      header.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    header.addEventListener("pointermove", (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const left = Math.max(0, Math.min(innerWidth - wrap.offsetWidth, event.clientX - drag.offsetX));
      const top = Math.max(0, Math.min(innerHeight - wrap.offsetHeight, event.clientY - drag.offsetY));
      wrap.style.left = `${left}px`;
      wrap.style.top = `${top}px`;
    });
    const finishDrag = async (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      drag = null;
      const rect = wrap.getBoundingClientRect();
      try {
        await chrome.storage.local.set({ panelPosition: { left: rect.left, top: rect.top } });
      } catch (error) {
        showToast(`บันทึกตำแหน่งหน้าต่างไม่สำเร็จ: ${error.message}`, true);
      }
    };
    header.addEventListener("pointerup", finishDrag);
    header.addEventListener("pointercancel", finishDrag);
    window.addEventListener("resize", () => {
      if (!wrap.style.left || !wrap.style.top) return;
      const rect = wrap.getBoundingClientRect();
      wrap.style.left = `${Math.max(0, Math.min(innerWidth - wrap.offsetWidth, rect.left))}px`;
      wrap.style.top = `${Math.max(0, Math.min(innerHeight - wrap.offsetHeight, rect.top))}px`;
    });

    Promise.all([
      chrome.storage.sync.get({ mode: "both" }),
      chrome.storage.local.get({ panelPosition: null, panelHidden: false, panelCollapsed: false, platformMode: "zaapi" })
    ]).then(([{ mode }, settings]) => {
      currentPlatformMode = settings.platformMode === "platform" ? "platform" : "zaapi";
      applyPlatformThemeToWrap(wrap, launcher, currentPlatformMode);
      lastPageKey = "";
      addButton();
      const enabled = mode !== "shortcut";
      wrap.dataset.modeHidden = String(!enabled);
      if (settings.panelPosition && Number.isFinite(settings.panelPosition.left) &&
          Number.isFinite(settings.panelPosition.top)) {
        wrap.style.left = `${Math.max(0, Math.min(innerWidth - wrap.offsetWidth, settings.panelPosition.left))}px`;
        wrap.style.top = `${Math.max(0, Math.min(innerHeight - wrap.offsetHeight, settings.panelPosition.top))}px`;
        wrap.style.right = "auto";
        wrap.style.bottom = "auto";
      }
      if (settings.panelCollapsed) {
        wrap.dataset.collapsed = "true";
        wrap.querySelector('[data-panel-action="collapse"]').textContent = "+";
      }
      wrap.style.display = enabled && !settings.panelHidden ? "block" : "none";
      launcher.style.display = enabled && settings.panelHidden ? "block" : "none";
    }).catch((error) => showToast(`โหลดการตั้งค่าหน้าต่างไม่สำเร็จ: ${error.message}`, true));
  }

  function findIhavecpuSearchInput() {
    const selectors = [
      'input[placeholder*="ค้นหาสินค้า" i]',
      'input[placeholder*="ค้นหา" i]',
      'input[aria-label*="ค้นหา" i]',
      'header input[type="text"], header input[type="search"]',
      'nav input[type="text"], nav input[type="search"]',
      'input[type="search"]',
      'input[name="search" i]',
      'input[name="keyword" i]',
      'input[name="q" i]'
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && visible(el)) return el;
    }
    return null;
  }

  async function fillAndSearchIhavecpu(keyword) {
    if (typeof keyword !== "string" || !keyword.trim()) {
      return { ok: false, error: "ไม่มีคำค้นหา" };
    }
    const cleanKeyword = keyword.trim();

    let searchInput = findIhavecpuSearchInput();
    if (!searchInput) {
      const started = Date.now();
      while (Date.now() - started < 4000) {
        await new Promise((r) => setTimeout(r, 200));
        searchInput = findIhavecpuSearchInput();
        if (searchInput) break;
      }
    }

    if (!searchInput) {
      location.href = `https://www.ihavecpu.com/category?keyword=${encodeURIComponent(cleanKeyword)}`;
      return { ok: true, fallback: true };
    }

    try { searchInput.scrollIntoView({ behavior: "smooth", block: "center" }); } catch {}
    searchInput.focus();

    try {
      const proto = Object.getPrototypeOf(searchInput);
      const desc = Object.getOwnPropertyDescriptor(proto, "value");
      if (desc?.set) {
        desc.set.call(searchInput, cleanKeyword);
      } else {
        searchInput.value = cleanKeyword;
      }
    } catch {
      searchInput.value = cleanKeyword;
    }

    searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    searchInput.dispatchEvent(new Event("change", { bubbles: true }));

    const enterOpts = { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true };
    searchInput.dispatchEvent(new KeyboardEvent("keydown", enterOpts));
    searchInput.dispatchEvent(new KeyboardEvent("keypress", enterOpts));
    searchInput.dispatchEvent(new KeyboardEvent("keyup", enterOpts));

    const form = searchInput.closest("form");
    const searchBtn = form?.querySelector('button[type="submit"], button, [role="button"]') ||
                      searchInput.parentElement?.querySelector('button, [role="button"], svg, i') ||
                      document.querySelector('button[type="submit"], [class*="search"] button');
    if (searchBtn) {
      try { searchBtn.click(); } catch {}
    } else if (form) {
      try { form.submit(); } catch {}
    }

    setTimeout(() => {
      const curSearch = location.search || "";
      const curPath = location.pathname || "";
      if (!curSearch.includes("keyword=") && !curPath.includes("/category") && !curPath.includes("/search")) {
        location.href = `https://www.ihavecpu.com/category?keyword=${encodeURIComponent(cleanKeyword)}`;
      }
    }, 1200);

    return { ok: true };
  }

  function initZaapiSearchPanel() {
    if (location.hostname !== "app.zaapi.com") return;
    if (document.getElementById(ZAAPI_PANEL_ID)) return;

    if (!document.getElementById(ZAAPI_STYLE_ID)) {
      const style = document.createElement("style");
      style.id = ZAAPI_STYLE_ID;
      style.textContent = `
        #${ZAAPI_PANEL_ID} {
          position: fixed !important;
          z-index: 2147483647 !important;
          width: 250px !important;
          max-width: calc(100vw - 32px) !important;
          height: auto !important;
          min-height: 0 !important;
          max-height: max-content !important;
          border-radius: 9px !important;
          background: #1e222b !important;
          color: #f1f5f9 !important;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.40) !important;
          border: 1px solid #333a48 !important;
          font: 12px Arial, Tahoma, sans-serif !important;
          overflow: hidden !important;
          display: block;
          transition: border-color .18s ease, box-shadow .18s ease;
        }
        #${ZAAPI_PANEL_ID} * { box-sizing: border-box; }
        #${ZAAPI_PANEL_ID}:hover {
          border-color: #475569 !important;
          box-shadow: 0 6px 24px rgba(0, 0, 0, 0.48) !important;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-header {
          display: flex !important;
          align-items: center !important;
          justify-content: space-between !important;
          padding: 5px 8px !important;
          background: #181b22 !important;
          border-bottom: 1px solid #2d3340 !important;
          cursor: move !important;
          user-select: none !important;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-title {
          font-weight: 700 !important;
          font-size: 11.5px !important;
          color: #f1f5f9 !important;
          display: flex !important;
          align-items: center !important;
          gap: 5px !important;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-title-brand {
          color: #ef4444 !important;
          font-weight: 800 !important;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-controls {
          display: flex !important;
          align-items: center !important;
          gap: 3px !important;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-controls button {
          border: 0 !important;
          background: #2a303c !important;
          color: #cbd5e1 !important;
          width: 18px !important;
          height: 18px !important;
          border-radius: 4px !important;
          cursor: pointer !important;
          font-size: 11px !important;
          font-weight: 700 !important;
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          padding: 0 !important;
          transition: background .15s ease, color .15s ease;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-controls button:hover {
          background: #374151 !important;
          color: #ffffff !important;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-body {
          padding: 6px 8px !important;
          display: flex !important;
          flex-direction: column !important;
          gap: 5px !important;
          height: auto !important;
          min-height: 0 !important;
        }
        #${ZAAPI_PANEL_ID}[data-collapsed="true"] .ihc-zaapi-body {
          display: none !important;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-input-group {
          display: flex !important;
          align-items: center !important;
          gap: 5px !important;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-input {
          flex: 1 !important;
          min-width: 0 !important;
          padding: 5px 7px !important;
          border: 1px solid #333a48 !important;
          border-radius: 6px !important;
          font: 11.5px Arial, Tahoma, sans-serif !important;
          color: #f8fafc !important;
          outline: none !important;
          background: #11141a !important;
          transition: border-color .15s ease, box-shadow .15s ease;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-input:focus {
          border-color: #ef4444 !important;
          box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.22) !important;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-btn-search {
          border: 0 !important;
          border-radius: 6px !important;
          background: #d71920 !important;
          color: #ffffff !important;
          padding: 5px 9px !important;
          font: 700 11.5px Arial, Tahoma, sans-serif !important;
          cursor: pointer !important;
          white-space: nowrap !important;
          transition: background .15s ease, transform .1s ease;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-btn-search:hover {
          background: #b9151b !important;
        }
        #${ZAAPI_PANEL_ID} .ihc-zaapi-btn-search:active {
          transform: scale(0.97) !important;
        }
        #${ZAAPI_PANEL_ID}-launcher {
          position: fixed !important;
          right: 20px !important;
          bottom: 20px !important;
          z-index: 2147483647 !important;
          border: 0 !important;
          border-radius: 14px !important;
          padding: 5px 10px !important;
          background: #d71920 !important;
          color: #fff !important;
          box-shadow: 0 3px 12px rgba(215, 25, 32, 0.35) !important;
          font: 700 11.5px Arial, Tahoma, sans-serif !important;
          cursor: pointer !important;
          display: none;
          align-items: center !important;
          gap: 4px !important;
          transition: background .15s ease, transform .1s ease;
        }
        #${ZAAPI_PANEL_ID}-launcher:hover {
          background: #b9151b !important;
          transform: translateY(-1px) !important;
        }
      `;
      document.documentElement.appendChild(style);
    }

    const panel = document.createElement("div");
    panel.id = ZAAPI_PANEL_ID;
    panel.style.right = "20px";
    panel.style.bottom = "20px";
    panel.innerHTML = `
      <div class="ihc-zaapi-header">
        <span class="ihc-zaapi-title">
          <span class="ihc-zaapi-title-brand">iHAVECPU</span> • ค้นหาสินค้า
        </span>
        <div class="ihc-zaapi-controls">
          <button type="button" data-zaapi-action="collapse" title="ย่อหน้าต่าง" aria-label="ย่อหน้าต่าง">−</button>
          <button type="button" data-zaapi-action="hide" title="ซ่อนหน้าต่าง" aria-label="ซ่อนหน้าต่าง">×</button>
        </div>
      </div>
      <div class="ihc-zaapi-body">
        <div class="ihc-zaapi-input-group">
          <input type="text"
                 class="ihc-zaapi-input"
                 placeholder="พิมพ์ค้นหา iHAVECPU..."
                 aria-label="พิมพ์ค้นหาสินค้าใน iHAVECPU" />
          <button type="button" class="ihc-zaapi-btn-search">ค้นหา</button>
        </div>
      </div>
    `;

    const inputEl = panel.querySelector(".ihc-zaapi-input");
    const searchBtn = panel.querySelector(".ihc-zaapi-btn-search");

    const doSearch = async () => {
      const keyword = (inputEl?.value || "").trim();
      if (!keyword) {
        showToast("กรุณาพิมพ์ชื่อสินค้าที่ต้องการค้นหา", true);
        inputEl?.focus();
        return;
      }
      showToast(`กำลังส่งคำค้นหา "${keyword}" ไปยังหน้าเว็บ iHAVECPU...`);
      try {
        const response = await chrome.runtime.sendMessage({
          type: "SEARCH_IHAVECPU_FROM_ZAAPI",
          keyword: keyword
        });
        if (!response?.ok) {
          showToast(response?.error || "ค้นหาใน iHAVECPU ไม่สำเร็จ", true);
        }
      } catch (err) {
        showToast(err.message || "ค้นหาใน iHAVECPU ไม่สำเร็จ", true);
      }
    };

    searchBtn.addEventListener("click", doSearch);
    inputEl.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        doSearch();
      }
    });

    const launcher = document.createElement("button");
    launcher.id = `${ZAAPI_PANEL_ID}-launcher`;
    launcher.type = "button";
    launcher.innerHTML = `<span>🔍</span> <span>ค้นหา iHAVECPU</span>`;
    launcher.addEventListener("click", () => {
      panel.style.display = "block";
      launcher.style.display = "none";
      chrome.storage.local.set({ zaapiPanelHidden: false }).catch(() => {});
      inputEl?.focus();
    });

    panel.addEventListener("click", (e) => {
      const actionBtn = e.target.closest("button[data-zaapi-action]");
      if (!actionBtn) return;
      const action = actionBtn.dataset.zaapiAction;
      if (action === "collapse") {
        const collapsed = panel.dataset.collapsed !== "true";
        panel.dataset.collapsed = String(collapsed);
        actionBtn.textContent = collapsed ? "+" : "−";
        actionBtn.setAttribute("aria-label", collapsed ? "ขยายหน้าต่าง" : "ย่อหน้าต่าง");
        chrome.storage.local.set({ zaapiPanelCollapsed: collapsed }).catch(() => {});
      } else if (action === "hide") {
        panel.style.display = "none";
        launcher.style.display = "inline-flex";
        chrome.storage.local.set({ zaapiPanelHidden: true }).catch(() => {});
      }
    });

    let drag = null;
    const header = panel.querySelector(".ihc-zaapi-header");
    header.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button")) return;
      const rect = panel.getBoundingClientRect();
      drag = { pointerId: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
      panel.style.left = `${rect.left}px`;
      panel.style.top = `${rect.top}px`;
      panel.style.right = "auto";
      panel.style.bottom = "auto";
      header.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    header.addEventListener("pointermove", (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const left = Math.max(0, Math.min(innerWidth - panel.offsetWidth, event.clientX - drag.offsetX));
      const top = Math.max(0, Math.min(innerHeight - panel.offsetHeight, event.clientY - drag.offsetY));
      panel.style.left = `${left}px`;
      panel.style.top = `${top}px`;
    });
    const finishDrag = async (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      drag = null;
      const rect = panel.getBoundingClientRect();
      chrome.storage.local.set({ zaapiPanelPosition: { left: rect.left, top: rect.top } }).catch(() => {});
    };
    header.addEventListener("pointerup", finishDrag);
    header.addEventListener("pointercancel", finishDrag);

    window.addEventListener("resize", () => {
      if (!panel.style.left || !panel.style.top) return;
      const rect = panel.getBoundingClientRect();
      panel.style.left = `${Math.max(0, Math.min(innerWidth - panel.offsetWidth, rect.left))}px`;
      panel.style.top = `${Math.max(0, Math.min(innerHeight - panel.offsetHeight, rect.top))}px`;
    });

    panel.style.display = "block";

    const mount = () => {
      const parent = document.body || document.documentElement;
      if (!parent) return;
      if (!document.getElementById(ZAAPI_PANEL_ID)) parent.appendChild(panel);
      if (!document.getElementById(`${ZAAPI_PANEL_ID}-launcher`)) parent.appendChild(launcher);
    };

    chrome.storage.local.get({
      zaapiPanelPosition: null,
      zaapiPanelHidden: false,
      zaapiPanelCollapsed: false
    }).then((settings) => {
      if (settings.zaapiPanelPosition && Number.isFinite(settings.zaapiPanelPosition.left) &&
          Number.isFinite(settings.zaapiPanelPosition.top)) {
        panel.style.left = `${Math.max(0, Math.min(innerWidth - panel.offsetWidth, settings.zaapiPanelPosition.left))}px`;
        panel.style.top = `${Math.max(0, Math.min(innerHeight - panel.offsetHeight, settings.zaapiPanelPosition.top))}px`;
        panel.style.right = "auto";
        panel.style.bottom = "auto";
      }
      if (settings.zaapiPanelCollapsed) {
        panel.dataset.collapsed = "true";
        panel.querySelector('[data-zaapi-action="collapse"]').textContent = "+";
      }
      panel.style.display = !settings.zaapiPanelHidden ? "block" : "none";
      launcher.style.display = settings.zaapiPanelHidden ? "inline-flex" : "none";
    }).catch(() => {});

    if (document.body) {
      mount();
    } else {
      window.addEventListener("DOMContentLoaded", mount);
      setTimeout(mount, 300);
      setTimeout(mount, 1000);
    }
  }
  let lastPageKey = "";
  let syncIntervalId = null;
  function syncPageControls() {
    if (!chrome?.runtime?.id) {
      if (syncIntervalId) clearInterval(syncIntervalId);
      return;
    }
    if (location.hostname === "app.zaapi.com") {
      initZaapiSearchPanel();
      return;
    }
    const isIhc = /^https:\/\/(www\.)?ihavecpu\.com\//i.test(location.href);
    const snap = isIhc ? extract() : { title: "", price: "", sku: "" };
    const singleProduct = isIhc ? isSingleProductDetailPage(snap) : false;
    const pageKey = `${location.href}\n${document.title}\n${document.querySelector("main h1, h1")?.textContent || ""}\n${snap.title}\n${snap.price}\n${snap.sku}\n${singleProduct}\n${currentPlatformMode}`;
    if (pageKey === lastPageKey) return;
    lastPageKey = pageKey;
    addButton();
  }

  syncPageControls();
  window.addEventListener("popstate", syncPageControls);
  window.addEventListener("hashchange", syncPageControls);
  syncIntervalId = window.setInterval(syncPageControls, 500);

  chrome.storage.local.get({ updateStatus: null }).then(({ updateStatus }) => {
    if (updateStatus && (updateStatus.diskNeedsReload || updateStatus.remoteHasNewer)) {
      showUpdateNotice(updateStatus);
    }
  }).catch(() => {});

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.updateStatus) {
      showUpdateNotice(changes.updateStatus.newValue);
    }
    if (area === "local" && changes.platformMode) {
      currentPlatformMode = changes.platformMode.newValue === "platform" ? "platform" : "zaapi";
      lastPageKey = "";
      addButton();
    }
    if (area !== "sync" || !changes.mode) return;
    const wrap = document.getElementById(BUTTON_ID);
    const launcher = document.getElementById(`${BUTTON_ID}-launcher`);
    const enabled = changes.mode.newValue !== "shortcut";
    if (wrap) {
      wrap.dataset.modeHidden = String(!enabled);
      chrome.storage.local.get({ panelHidden: false }).then(({ panelHidden }) => {
        wrap.style.display = enabled && !panelHidden ? "block" : "none";
        if (launcher) launcher.style.display = enabled && panelHidden ? "block" : "none";
      }).catch((error) => showToast(`โหลดการตั้งค่าหน้าต่างไม่สำเร็จ: ${error.message}`, true));
    }
  });

  function isFormFieldChanged(el) {
    if (!el || el.disabled || el.readOnly) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === "input") {
      const type = (el.type || "text").toLowerCase();
      if (["hidden", "button", "submit", "reset", "image"].includes(type)) return false;
      if (type === "checkbox" || type === "radio") {
        return el.checked !== el.defaultChecked;
      }
      return el.value !== el.defaultValue && el.value.trim().length > 0;
    }
    if (tag === "textarea") {
      return el.value !== el.defaultValue && el.value.trim().length > 0;
    }
    if (tag === "select") {
      return [...el.options].some((opt) => opt.selected !== opt.defaultSelected);
    }
    return false;
  }

  function checkDIYUnsavedInput() {
    if (!/\/diy(?:\/|$)/i.test(location.pathname)) return false;
    for (const form of document.forms) {
      for (const el of form.elements) {
        if (isFormFieldChanged(el)) return true;
      }
    }
    const controls = document.querySelectorAll("input, select, textarea");
    for (const el of controls) {
      if (isFormFieldChanged(el)) return true;
    }
    return false;
  }

  function checkZaapiUnsavedInput() {
    if (location.hostname !== "app.zaapi.com") return false;
    const textareas = document.querySelectorAll("textarea");
    for (const ta of textareas) {
      if (!ta.disabled && !ta.readOnly && (ta.value || "").trim().length > 0) return true;
    }
    const editables = document.querySelectorAll('[contenteditable="true"]');
    for (const ce of editables) {
      if (ce.getAttribute("aria-disabled") === "true") continue;
      const text = (ce.innerText || ce.textContent || "").replace(/[\u200B\u00A0\s]+/g, "").trim();
      if (text.length > 0) return true;
    }
    const fileInputs = document.querySelectorAll('input[type="file"]');
    for (const fi of fileInputs) {
      if (fi.files && fi.files.length > 0) return true;
    }
    return false;
  }
  if (location.hostname === "app.zaapi.com") {
    initZaapiSearchPanel();
    let lastInteractionSentAt = 0;
    const notifyZaapiInteraction = () => {
      const now = Date.now();
      if (now - lastInteractionSentAt < 300) return;
      lastInteractionSentAt = now;
      try {
        if (chrome?.runtime?.id) {
          chrome.runtime.sendMessage({ type: "ZAAPI_TAB_INTERACTED" }).catch(() => {});
        }
      } catch {}
    };
    window.addEventListener("pointerdown", notifyZaapiInteraction, true);
    window.addEventListener("keydown", notifyZaapiInteraction, true);
    window.addEventListener("focus", notifyZaapiInteraction, true);
    if (document.hasFocus()) {
      notifyZaapiInteraction();
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "CHECK_UNSAVED_INPUT") {
      if (location.hostname === "app.zaapi.com") {
        sendResponse({
          hasUnsaved: checkZaapiUnsavedInput(),
          title: document.title?.trim() || "Zaapi"
        });
        return;
      }
      if (/^https:\/\/(www\.)?ihavecpu\.com\//i.test(location.href)) {
        sendResponse({
          hasUnsaved: checkDIYUnsavedInput(),
          title: document.title?.trim() || "iHAVECPU DIY"
        });
        return;
      }
      sendResponse({ hasUnsaved: false, title: document.title?.trim() || "" });
      return;
    }
    if (message?.type === "GET_PRODUCT_DATA") {
      const product = extract();
      sendResponse(product.title && product.price
        ? {
          text: formatProductText(product),
          imageUrl: product.imageUrl || "",
          imageUrls: product.imageUrls || (product.imageUrl ? [product.imageUrl] : []),
          allowTextOnlyFallback: true,
          fileName: `${(product.title || "ihavecpu-product").replace(/[\\/:*?"<>|]/g, "_").slice(0, 80)}.png`
        }
        : { error: "หาไม่พบชื่อสินค้า ราคา หรือรูป" });
      return;
    }
    if (message?.type === "PREPARE_ZAAPI_PRODUCT" && location.hostname === "app.zaapi.com") {
      prepareZaapiProduct(message)
        .then(sendResponse)
        .catch((error) => sendResponse({ ok: false, error: error.message || "แนบรูปใน Zaapi ไม่สำเร็จ" }));
      return true;
    }
    if (message?.type === "INSERT_ZAAPI_MESSAGE") {
      insertZaapiMessage(message.text)
        .then((result) => {
          if (result.ok) showToast("ใส่ข้อความในแชตแล้ว — ยังไม่ได้ส่ง");
          sendResponse(result);
        })
        .catch((error) => sendResponse({ ok: false, error: error.message || "ใส่ข้อความใน Zaapi ไม่สำเร็จ" }));
      return true;
    }
    if (message?.type === "FILL_AND_SEARCH_IHAVECPU") {
      fillAndSearchIhavecpu(message.keyword)
        .then(sendResponse)
        .catch((error) => sendResponse({ ok: false, error: error.message }));
      return true;
    }
    if (message?.type === "SHOW_STATUS") {
      showToast(message.message || "", message.isError === true);
    }
    if (message?.type === "SHOW_UPDATE_NOTICE") {
      showUpdateNotice(message.status);
    }
    if (message?.type === "TRIGGER_PROTOCOL_UPDATER") {
      try {
        const iframe = document.createElement("iframe");
        iframe.style.display = "none";
        iframe.src = "ihavecpu-updater://update";
        document.body.appendChild(iframe);
        setTimeout(() => iframe.remove(), 4000);
      } catch {}
    }
  });

  function isVisibleEditor(el) {
    return visible(el) && !el.disabled && !el.readOnly && el.getAttribute("aria-disabled") !== "true";
  }

  function findZaapiComposer() {
    const candidates = [...new Set(ZAAPI_SELECTORS.editors.flatMap((selector) => [...document.querySelectorAll(selector)]))]
      .filter(isVisibleEditor);
    const messageHint = /(message|chat|reply|ข้อความ|ตอบกลับ)/i;
    const hinted = candidates.find((el) => {
      const hint = [
        el.getAttribute("placeholder"),
        el.getAttribute("aria-label"),
        el.getAttribute("data-placeholder"),
        el.getAttribute("title")
      ].filter(Boolean).join(" ");
      return messageHint.test(hint);
    });
    if (hinted) return hinted;

    const focused = candidates.find((el) =>
      el === document.activeElement &&
      (el.matches(ZAAPI_SELECTORS.textarea) || el.matches(ZAAPI_SELECTORS.contentEditable))
    );
    if (focused) return focused;

    const textEditors = candidates.filter((el) =>
      el.matches(ZAAPI_SELECTORS.textarea) || el.matches(ZAAPI_SELECTORS.contentEditable)
    );
    return textEditors.length === 1 ? textEditors[0] : null;
  }

  function waitForZaapiComposer(timeoutMs = 8000) {
    const immediate = findZaapiComposer();
    if (immediate) return Promise.resolve(immediate);
    return new Promise((resolve) => {
      const startedAt = Date.now();
      const timer = setInterval(() => {
        const found = findZaapiComposer();
        if (found) {
          clearInterval(timer);
          resolve(found);
        } else if (Date.now() - startedAt >= timeoutMs) {
          clearInterval(timer);
          resolve(null);
        }
      }, 250);
    });
  }

  async function insertZaapiMessage(text) {
    if (location.hostname !== "app.zaapi.com" || typeof text !== "string" || !text.trim()) {
      return { ok: false, error: "คำขอใส่ข้อความไม่ถูกต้อง" };
    }
    const editor = await waitForZaapiComposer(8000);
    if (!editor) {
      return { ok: false, error: "ไม่พบช่องพิมพ์ข้อความในแชต Zaapi กรุณาเปิดห้องแชตก่อน" };
    }

    editor.focus();
    if (editor.matches(ZAAPI_SELECTORS.textarea)) {
      const current = editor.value || "";
      if (current.includes(text)) return { ok: true, alreadyPresent: true };
      const next = current ? `${current}\n\n${text}` : text;
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
      setter.call(editor, next);
      editor.setSelectionRange(next.length, next.length);
      editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      return { ok: true };
    }
    const current = editor.innerText || editor.textContent || "";
    if (current.includes(text)) return { ok: true, alreadyPresent: true };
    const insertion = current.trim() ? `\n\n${text}` : text;
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    const fragment = document.createDocumentFragment();
    insertion.split("\n").forEach((line, index) => {
      if (index) fragment.append(document.createElement("br"));
      if (line) fragment.append(document.createTextNode(line));
    });
    const lastNode = fragment.lastChild;
    range.insertNode(fragment);
    if (lastNode) {
      range.setStartAfter(lastNode);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: insertion }));
    return { ok: true };
  }

  function findZaapiImageInput(editor) {
    const isImageAccept = (accept) => {
      const a = (accept || "").trim().toLowerCase();
      if (!a || a === "*/*") return true;
      return /(image|\.png|\.jpe?g|\.webp|\.gif)/i.test(a);
    };

    const isExplicitNonImage = (accept) => {
      const a = (accept || "").trim().toLowerCase();
      if (!a) return false;
      return /(application\/pdf|\.pdf|\.doc|\.docx|\.xls|\.xlsx|\.zip|\.rar|\.txt|\.csv)/i.test(a) && !/image/i.test(a);
    };

    const getScore = (input) => {
      const accept = (input.accept || "").toLowerCase();
      let score = 0;
      if (/image/i.test(accept)) score += 50;
      if (/(png|jpe?g|webp|gif)/i.test(accept)) score += 40;
      if (accept === "*/*" || !accept) score += 10;
      if (input.name && /image|photo|pic|file/i.test(input.name)) score += 15;
      if (input.id && /image|photo|pic|file/i.test(input.id)) score += 15;
      return score;
    };

    const scopes = [];
    if (editor) {
      const composer = editor.closest(ZAAPI_SELECTORS.imageComposer);
      if (composer) scopes.push(composer);

      let curr = editor.parentElement;
      let depth = 0;
      while (curr && depth < 8) {
        if (curr.querySelector(ZAAPI_SELECTORS.imageInputs)) {
          if (!scopes.includes(curr)) scopes.push(curr);
          break;
        }
        curr = curr.parentElement;
        depth++;
      }

      const chatContainer = editor.closest('[class*="conversation"], [class*="chat"], [class*="inbox"], main, body');
      if (chatContainer && !scopes.includes(chatContainer)) scopes.push(chatContainer);
    }
    scopes.push(document);

    for (const scope of scopes) {
      const rawInputs = [...scope.querySelectorAll(ZAAPI_SELECTORS.imageInputs)];
      if (!rawInputs.length) continue;

      const validInputs = rawInputs.filter((inp) => !isExplicitNonImage(inp.accept) && isImageAccept(inp.accept));
      if (!validInputs.length) continue;

      validInputs.sort((a, b) => getScore(b) - getScore(a));
      return validInputs[0];
    }
    return null;
  }

  async function prepareZaapiProduct({ text, imageDataUrl, fileName }) {
    if (location.hostname !== "app.zaapi.com" || typeof text !== "string" || !text.trim()) {
      throw new Error("ข้อมูลสินค้าไม่ถูกต้อง");
    }
    if (typeof imageDataUrl !== "string" || !/^data:image\/[a-z0-9.+-]+;base64,/i.test(imageDataUrl)) {
      throw new Error("ข้อมูลรูปสินค้าไม่ถูกต้อง");
    }
    const editor = await waitForZaapiComposer(8000);
    if (!editor) throw new Error("ไม่พบช่องพิมพ์ข้อความใน Zaapi (ช่องพิมพ์แชต) กรุณาเปิดห้องแชตก่อน");
    const imageInput = findZaapiImageInput(editor);
    if (!imageInput) throw new Error("ไม่พบช่องแนบรูปของช่องพิมพ์แชต Zaapi");

    let imageBlob = await (await fetch(imageDataUrl)).blob();
    if (!imageBlob.type.startsWith("image/") || imageBlob.size > 16 * 1024 * 1024) {
      throw new Error("ไฟล์รูปไม่ถูกต้องหรือมีขนาดใหญ่เกินไป");
    }
    if (!/^image\/(?:png|jpeg|webp)$/i.test(imageBlob.type)) {
      try {
        const bitmap = await createImageBitmap(imageBlob);
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const converted = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        if (converted) imageBlob = converted;
      } catch {}
    }
    const rawExt = (imageBlob.type.split("/")[1] || "png").replace(/[^a-z0-9]/gi, "");
    const extension = imageBlob.type === "image/jpeg" ? "jpg" : (rawExt || "png");
    const baseName = (fileName || "ihavecpu-product").replace(/\.[^.]+$/, "");
    const imageFile = new File([imageBlob], `${baseName}.${extension}`, { type: imageBlob.type });
    const transfer = new DataTransfer();
    [...imageInput.files].forEach((file) => {
      if (file.name !== imageFile.name || file.size !== imageFile.size) transfer.items.add(file);
    });
    transfer.items.add(imageFile);

    const inserted = await insertZaapiMessage(text);
    if (!inserted.ok) throw new Error(inserted.error || "ใส่ข้อความใน Zaapi ไม่สำเร็จ");
    imageInput.files = transfer.files;
    if (![...imageInput.files].some((file) => file.name === imageFile.name && file.size === imageFile.size)) {
      throw new Error("Zaapi ไม่รับไฟล์รูปในช่องพิมพ์แชต กรุณาแนบรูปด้วยตนเอง");
    }
    imageInput.dispatchEvent(new Event("input", { bubbles: true }));
    imageInput.dispatchEvent(new Event("change", { bubbles: true }));
    showToast("ใส่ข้อความและแนบรูปในแชตแล้ว ยังไม่ได้ส่ง — ตรวจสอบแล้วกดส่งเอง");
    return { ok: true, textInserted: true, imageAttached: true, sent: false };
  }

  function resumePendingActionIfAny() {
    if (!/^https:\/\/(www\.)?ihavecpu\.com\//i.test(location.href)) return;
    let raw = null;
    try {
      raw = sessionStorage.getItem(PENDING_ACTION_STORAGE_KEY);
      if (raw) sessionStorage.removeItem(PENDING_ACTION_STORAGE_KEY);
    } catch {
      return;
    }
    if (!raw) return;

    let pending;
    try {
      pending = JSON.parse(raw);
    } catch {
      return;
    }
    if (!pending?.kind || typeof pending.timestamp !== "number" || Date.now() - pending.timestamp > 45000) {
      return;
    }

    setTimeout(() => {
      showToast("รีเซ็ตหน้าเว็บแล้ว กำลังทำรายการต่อให้อัตโนมัติ...", false);
      doCopy(pending.kind, true);
    }, 1000);
  }

  function detectZaapiStaffInfo() {
    if (!/^https:\/\/app\.zaapi\.com\//i.test(location.href)) return;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (/user|profile|auth|account|current_user/i.test(key || "")) {
          try {
            const val = JSON.parse(localStorage.getItem(key));
            const name = val?.name || val?.user?.name || val?.displayName || val?.fullName || val?.username;
            if (name && typeof name === "string" && name.trim().length >= 2 && !name.includes("@")) {
              const normName = name.replace(/\s+/g, " ").trim();
              if (!/(วันหยุด|ประกาศ|บัญชี|การเงิน|จัดการ|ขนส่ง|คำสั่งซื้อ|หน้าหลัก|ตั้งค่า)/i.test(normName)) {
                chrome.runtime.sendMessage({
                  type: "SYNC_STAFF_INFO",
                  staff: normName,
                  branch: ""
                }).catch(() => {});
                return;
              }
            }
          } catch {}
        }
      }
      const userEl = document.querySelector("[class*='user-name'], [class*='userName'], [class*='profile-name'], [data-testid*='user'], header [class*='avatar'] + *");
      if (userEl) {
        const text = (userEl.textContent || "").trim();
        if (text && text.length >= 2 && text.length <= 40 && !/(หน้าหลัก|ตั้งค่า|แชท|ออกจากระบบ)/.test(text)) {
          chrome.runtime.sendMessage({
            type: "SYNC_STAFF_INFO",
            staff: text,
            branch: ""
          }).catch(() => {});
        }
      }
    } catch {}
  }

  addButton();
  resumePendingActionIfAny();
  setTimeout(detectZaapiStaffInfo, 3000);
  setTimeout(detectZaapiStaffInfo, 10000);
})();