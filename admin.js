"use strict";

// ============================================================================
// Mtaani Fresh — Admin Dashboard Logic
// Security: Every action is verified by Supabase Auth + PostgreSQL RLS
// (public.is_admin()). Uses only safe DOM APIs (zero innerHTML).
// ============================================================================

const STORAGE_BUCKET = (window.MTAANI_CONFIG && window.MTAANI_CONFIG.storageBucket) || "product-images";
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
const ORDER_STATUSES = ["New", "Confirmed", "Delivered", "Cancelled"];
const CSV_ROW_LIMIT = 500;
const CSV_COLUMNS = ["product_name", "category", "base_price", "group", "option", "extra_price", "stock_qty", "is_default", "id"];

const CATEGORY_ICONS = {
  Breakfast: "🍳",
  Bakery: "🍞",
  "Dairy Products": "🥛",
  Snacks: "🍩",
  Drinks: "🍵",
  Groceries: "🛒",
  "Fresh Produce": "🥬",
  Cereals: "🌾",
  "Legumes": "🫘",
  "Cosmetics": "🧴",
  "Cooking Essentials": "🧂",
  "Canned Foods": "🥫",
};

const client = window.createMtaaniSupabaseClient();

// ---------- DOM Elements ----------
const authGate = document.getElementById("auth-gate");
const authGateText = document.getElementById("auth-gate-text");
const appShell = document.getElementById("app-shell");
const adminEmailEl = document.getElementById("admin-email");
const logoutBtn = document.getElementById("logout-btn");
const globalAlert = document.getElementById("global-alert");
const toastEl = document.getElementById("admin-toast");

const tabButtons = document.querySelectorAll(".tab-btn[data-tab]");
const tabPanels = {
  products: document.getElementById("tab-products"),
  orders: document.getElementById("tab-orders"),
  announcements: document.getElementById("tab-announcements"),
};

// Stats
const statTotalProducts = document.getElementById("stat-total-products");
const statInStock = document.getElementById("stat-in-stock");
const statOutOfStock = document.getElementById("stat-out-of-stock");
const statNewOrders = document.getElementById("stat-new-orders");
const newOrdersBadge = document.getElementById("new-orders-badge");

// Products toolbar, modal, form & list
const addProductBtn = document.getElementById("add-product-btn");
const productModal = document.getElementById("product-modal");
const closeProductModalBtn = document.getElementById("close-product-modal");
const productFormAlert = document.getElementById("product-form-alert");
const productSearchInput = document.getElementById("admin-product-search");
const adminClearSearchBtn = document.getElementById("admin-clear-search");
const adminCategoryFilter = document.getElementById("admin-category-filter");
const adminStatusFilter = document.getElementById("admin-status-filter");
const adminResetFiltersBtn = document.getElementById("admin-reset-filters");

const productForm = document.getElementById("product-form");
const productFormTitle = document.getElementById("product-form-title");
const productIdInput = document.getElementById("product-id");
const productImageInput = document.getElementById("product-image");
const imagePreview = document.getElementById("image-preview");
const imagePreviewPlaceholder = document.getElementById("image-preview-placeholder");
const removeImageBtn = document.getElementById("remove-image-btn");
const productNameInput = document.getElementById("product-name");
const productPriceInput = document.getElementById("product-price");
const productSizeInput = document.getElementById("product-size");
const productStockInput = document.getElementById("product-stock");
const productCategoryInput = document.getElementById("product-category");
const productDescInput = document.getElementById("product-description");
const productAvailableInput = document.getElementById("product-available");
const addOptionGroupBtn = document.getElementById("add-option-group");
const optionGroupsEditor = document.getElementById("option-groups-editor");
const optionPricePreview = document.getElementById("option-price-preview");
const saveProductBtn = document.getElementById("save-product-btn");
const cancelEditBtn = document.getElementById("cancel-edit-btn");
const refreshProductsBtn = document.getElementById("refresh-products");
const productsList = document.getElementById("products-list");
const productsEmpty = document.getElementById("products-empty");
const productsEmptyText = document.getElementById("products-empty-text");
const productCountLabel = document.getElementById("product-count-label");
const productsCsvFile = document.getElementById("products-csv-file");
const exportProductsCsvBtn = document.getElementById("export-products-csv");
const downloadProductsTemplateBtn = document.getElementById("download-products-template");
const importProductsCsvBtn = document.getElementById("import-products-csv");
const csvPreviewStatus = document.getElementById("csv-preview-status");
const csvPreviewWrap = document.getElementById("csv-preview-wrap");
const csvPreviewSummaryText = document.getElementById("csv-preview-summary-text");
const csvPreviewBody = document.getElementById("csv-preview-body");
const csvReplaceConfirmWrap = document.getElementById("csv-replace-confirm-wrap");
const csvReplaceConfirm = document.getElementById("csv-replace-confirm");

// Orders
const orderFilterBar = document.getElementById("order-filter-bar");
const refreshOrdersBtn = document.getElementById("refresh-orders");
const ordersTbody = document.getElementById("orders-tbody");
const ordersEmpty = document.getElementById("orders-empty");

// Announcements
const announcementForm = document.getElementById("announcement-form");
const announcementFormTitle = document.getElementById("announcement-form-title");
const announcementIdInput = document.getElementById("announcement-id");
const announcementMessageInput = document.getElementById("announcement-message");
const announcementActiveInput = document.getElementById("announcement-active");
const saveAnnouncementBtn = document.getElementById("save-announcement-btn");
const cancelAnnouncementBtn = document.getElementById("cancel-announcement-btn");
const refreshAnnouncementsBtn = document.getElementById("refresh-announcements");
const announcementsList = document.getElementById("announcements-list");
const announcementsEmpty = document.getElementById("announcements-empty");

// ---------- App State ----------
let products = [];
let orders = [];
let announcements = [];
let activeOrderFilter = "All";
let productSearchQuery = "";
let productCategoryFilter = "All";
let productStatusFilter = "All";
let editingProduct = null;
let selectedFile = null;
let previewObjectUrl = null;
let clearExistingImage = false;
let toastTimer = null;
let optionGroupSerial = 0;
let csvImportPreview = [];
let csvImportProducts = [];

// ---------- Helpers ----------
function formatKsh(amount) {
  return `KSh ${Number(amount || 0).toLocaleString("en-KE")}`;
}

function formatDate(isoString) {
  try {
    return new Intl.DateTimeFormat("en-KE", {
      timeZone: "Africa/Nairobi",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(isoString));
  } catch (error) {
    return String(isoString || "");
  }
}

function neutralizeCsvFormula(value) {
  const textValue = value === null || value === undefined ? "" : String(value);
  return /^[\s\u0000-\u001f]*[=+\-@]/.test(textValue) ? `'${textValue}` : textValue;
}

function csvCell(value) {
  const textValue = neutralizeCsvFormula(value);
  return /[",\r\n]/.test(textValue) ? `"${textValue.replace(/"/g, '""')}"` : textValue;
}

function downloadCsv(filename, rows) {
  const text = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportProductsCsv() {
  const { data: groups, error } = await client
    .from("product_option_groups")
    .select("product_id, name, sort_order, product_options(name, extra_price, stock_qty, is_default, sort_order)")
    .order("sort_order", { ascending: true });
  if (error) {
    showAlert(`Could not export product options: ${error.message}`);
    return;
  }
  const groupsByProduct = new Map();
  for (const group of groups || []) {
    if (!groupsByProduct.has(group.product_id)) groupsByProduct.set(group.product_id, []);
    groupsByProduct.get(group.product_id).push(group);
  }
  const rows = [CSV_COLUMNS];
  for (const product of products) {
    const productGroups = groupsByProduct.get(product.id) || [];
    const productRows = productGroups.flatMap((group) => (group.product_options || []).map((option) => [
      product.name, product.category, product.price, group.name, option.name,
      option.extra_price, option.stock_qty ?? "", option.is_default ? "true" : "false", product.id,
    ]));
    rows.push(...(productRows.length ? productRows : [[product.name, product.category, product.price, "", "", "", "", "", product.id]]));
  }
  downloadCsv("mtaani-fresh-products.csv", rows);
}

function downloadProductsCsvTemplate() {
  downloadCsv("mtaani-fresh-products-template.csv", [
    CSV_COLUMNS,
    ["EXAMPLE ONLY - Spiced Chai", "Drinks", 50, "Size", "Regular", 0, "", "true", ""],
    ["EXAMPLE ONLY - Mandazi", "Snacks", 10, "", "", "", "", "", ""],
  ]);
}

function parseCsv(text) {
  const records = [];
  let record = [];
  let value = "";
  let inQuotes = false;
  let physicalLine = 1;
  let recordLine = 1;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') {
        value += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        value += char;
        if (char === "\n") physicalLine += 1;
      }
    } else if (char === '"' && value.length === 0) {
      inQuotes = true;
    } else if (char === ",") {
      record.push(value);
      value = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      record.push(value);
      records.push({ cells: record, lineNumber: recordLine });
      record = [];
      value = "";
      physicalLine += 1;
      recordLine = physicalLine;
    } else {
      value += char;
    }
  }
  if (inQuotes) throw new Error("The CSV has a quoted value that was not closed.");
  if (value.length > 0 || record.length > 0) {
    record.push(value);
    records.push({ cells: record, lineNumber: recordLine });
  }
  return records;
}

function setCsvStatus(message, show = true) {
  csvPreviewStatus.textContent = message;
  csvPreviewStatus.hidden = !show;
}

function renderCsvPreview() {
  csvPreviewBody.replaceChildren();
  let readyRows = 0;
  let failedRows = 0;
  let replacementProductCount = 0;
  const replacementWarnings = [];
  for (const product of csvImportProducts) {
    if (product.replacementCount > 0 && product.errors.length === 0) {
      replacementProductCount += 1;
      replacementWarnings.push(`${neutralizeCsvFormula(product.name)}: ${product.replacementCount} option${product.replacementCount === 1 ? "" : "s"} will be replaced`);
    }
  }
  csvReplaceConfirmWrap.hidden = replacementProductCount === 0;
  if (replacementProductCount === 0) csvReplaceConfirm.checked = false;
  for (const row of csvImportPreview) {
    const tr = document.createElement("tr");
    const rowNumber = document.createElement("td");
    rowNumber.textContent = String(row.rowNumber);
    const name = document.createElement("td");
    name.textContent = neutralizeCsvFormula(row.productName || "(unnamed)");
    const optionText = document.createElement("td");
    const displayedOption = [row.groupName, row.optionName].filter(Boolean).join(" / ");
    optionText.textContent = neutralizeCsvFormula(displayedOption);
    const base = document.createElement("td");
    base.textContent = neutralizeCsvFormula(Number.isFinite(row.basePrice) ? row.basePrice : "");
    const extra = document.createElement("td");
    extra.textContent = neutralizeCsvFormula(Number.isFinite(row.extraPrice) ? row.extraPrice : "");
    const stock = document.createElement("td");
    stock.textContent = neutralizeCsvFormula(row.stockQty === null ? "Unlimited" : (Number.isFinite(row.stockQty) ? row.stockQty : ""));
    const defaultChoice = document.createElement("td");
    defaultChoice.textContent = row.groupName || row.optionName ? String(row.isDefault) : "";
    const action = document.createElement("td");
    action.textContent = row.product?.action || (row.id ? "Update" : "Add");
    const result = document.createElement("td");
    if (row.product?.importError) {
      result.textContent = `Product import failed: ${row.product.importError}`;
      result.className = "csv-row-error";
      failedRows += 1;
    } else if (row.product?.imported) {
      result.textContent = "Imported";
      result.className = "csv-row-ok";
      readyRows += 1;
    } else if (row.errors.length || row.product?.errors.length) {
      const messages = [...row.errors];
      if (row.product?.errors.length) {
        const rowNumbers = row.product.rows.map((item) => item.rowNumber).join(", ");
        messages.push(`whole product skipped (CSV rows ${rowNumbers}): ${row.product.errors.join("; ")}`);
      }
      result.textContent = messages.join("; ");
      result.className = "csv-row-error";
      failedRows += 1;
    } else {
      result.textContent = "Ready";
      result.className = "csv-row-ok";
      readyRows += 1;
    }
    tr.append(rowNumber, name, optionText, base, extra, stock, defaultChoice, action, result);
    csvPreviewBody.append(tr);
  }
  csvPreviewSummaryText.textContent = `${csvImportProducts.filter((product) => product.errors.length === 0 && !product.importError).length} valid product(s); ${failedRows} row(s) with errors; ${csvImportPreview.length} data rows`;
  csvReplaceConfirmWrap.querySelector("span").textContent = replacementWarnings.length
    ? `${replacementWarnings.join(". ")}. Check to confirm replacement.`
    : "I understand that the listed existing options will be replaced.";
  csvPreviewWrap.hidden = csvImportPreview.length === 0;
  const canImport = csvImportProducts.some((product) => product.errors.length === 0 && !product.imported && !product.importError);
  importProductsCsvBtn.disabled = !canImport || (replacementProductCount > 0 && !csvReplaceConfirm.checked);
}

async function previewProductsCsv(file) {
  csvImportPreview = [];
  csvImportProducts = [];
  csvPreviewBody.replaceChildren();
  csvPreviewWrap.hidden = true;
  csvReplaceConfirmWrap.hidden = true;
  csvReplaceConfirm.checked = false;
  importProductsCsvBtn.disabled = true;
  if (!file) {
    setCsvStatus("Choose a CSV file to preview.");
    return;
  }
  try {
    const { data: currentCatalog, error: catalogError } = await client
      .from("products")
      .select("*");
    if (catalogError) throw new Error(`Could not refresh catalog for dry run: ${catalogError.message}`);
    products = currentCatalog || [];
    const fileText = (await file.text()).replace(/^\uFEFF/, "");
    if (!fileText.trim()) throw new Error("The selected CSV file is empty.");
    const records = parseCsv(fileText);
    if (records.length < 2) throw new Error("The CSV needs a header row and at least one product row.");
    const headers = records[0].cells.map((header) => header.trim().toLowerCase());
    const duplicateHeaders = headers.filter((header, index) => headers.indexOf(header) !== index);
    if (duplicateHeaders.length) throw new Error(`CSV row 1 has duplicate column(s): ${[...new Set(duplicateHeaders)].join(", ")}.`);
    const requiredHeaders = CSV_COLUMNS.filter((header) => header !== "id");
    const missingHeaders = requiredHeaders.filter((header) => !headers.includes(header));
    if (missingHeaders.length) throw new Error(`CSV row 1 is missing required column(s): ${missingHeaders.join(", ")}.`);
    const unknownHeaders = headers.filter((header) => !CSV_COLUMNS.includes(header));
    if (unknownHeaders.length) throw new Error(`CSV row 1 has unknown column(s): ${unknownHeaders.join(", ")}. Use the downloaded template columns.`);

    const dataRows = records.slice(1).filter((row) => row.cells.some((cell) => cell.trim() !== ""));
    if (dataRows.length > CSV_ROW_LIMIT) {
      setCsvStatus(`This file has ${dataRows.length} data rows. The limit is ${CSV_ROW_LIMIT}; no rows were previewed or imported.`);
      return;
    }
    const categoryByLower = new Map(Object.keys(CATEGORY_ICONS).map((category) => [category.toLowerCase(), category]));
    csvImportPreview = dataRows.map((record) => {
      const cells = record.cells;
      const raw = Object.fromEntries(headers.map((header, column) => [header, String(cells[column] ?? "").trim()]));
      const errors = [];
      const id = raw.id || "";
      const name = raw.product_name || "";
      const price = raw.base_price === "" ? NaN : Number(raw.base_price);
      const category = categoryByLower.get((raw.category || "").toLowerCase());
      const optionName = raw.option || "";
      const groupName = raw.group || "";
      const hasOption = groupName !== "" || optionName !== "";
      const extraPrice = raw.extra_price === "" ? NaN : Number(raw.extra_price);
      const stockQty = raw.stock_qty === "" ? null : Number(raw.stock_qty);
      const isDefaultText = (raw.is_default || "").toLowerCase();
      if (cells.length > headers.length) errors.push(`row has ${cells.length - headers.length} extra column(s)`);
      if (!name) errors.push("product_name is required");
      if (name.length > 120) errors.push("product_name exceeds 120 characters");
      if (!/^\d+$/.test(raw.base_price) || !Number.isSafeInteger(price)) errors.push("base_price must be a whole number 0 or more");
      if (!category) errors.push("category is unknown or missing");
      if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) errors.push("id is not a valid product UUID");
      if (hasOption && (!groupName || !optionName)) errors.push("group and option must both be filled for an option row");
      if (groupName.length > 80) errors.push("group exceeds 80 characters");
      if (optionName.length > 100) errors.push("option exceeds 100 characters");
      if (hasOption && (!/^\d+$/.test(raw.extra_price) || !Number.isSafeInteger(extraPrice))) errors.push("extra_price must be a whole number 0 or more");
      if (hasOption && !["true", "false"].includes(isDefaultText)) errors.push("is_default must be true or false for each option row");
      if (!hasOption && (raw.extra_price !== "" || raw.stock_qty !== "" || raw.is_default !== "")) errors.push("extra_price, stock_qty, and is_default must be blank when group and option are blank");
      if (raw.stock_qty !== "" && (!/^\d+$/.test(raw.stock_qty) || !Number.isSafeInteger(stockQty))) errors.push("stock_qty must be blank or a whole number 0 or more");
      return { rowNumber: record.lineNumber, id, productName: name, groupName, optionName, basePrice: price, category, extraPrice, stockQty, isDefault: isDefaultText === "true", errors, imported: false, importError: "" };
    });

    const byName = new Map();
    for (const row of csvImportPreview) {
      if (!row.productName) continue;
      const key = row.productName.trim().toLowerCase();
      if (!byName.has(key)) byName.set(key, []);
      byName.get(key).push(row);
    }
    const existingByName = new Map();
    for (const product of products) {
      const key = String(product.name || "").trim().toLowerCase();
      if (!existingByName.has(key)) existingByName.set(key, []);
      existingByName.get(key).push(product);
    }
    const existingById = new Map(products.map((product) => [String(product.id).toLowerCase(), product]));
    for (const [key, rows] of byName) {
      const ids = [...new Set(rows.map((row) => row.id.toLowerCase()).filter(Boolean))];
      const name = rows[0].productName.trim();
      const groupRowNumbers = rows.map((row) => row.rowNumber).join(", ");
      const product = { key, name, rows, id: "", existing: null, groups: [], errors: [], replacementCount: 0, imported: false, importError: "" };
      for (const row of rows) row.product = product;
      if (ids.length > 1) product.errors.push(`conflicting ids on CSV rows ${groupRowNumbers}`);
      if (rows.some((row) => row.errors.length)) product.errors.push(`invalid CSV rows ${rows.filter((row) => row.errors.length).map((row) => row.rowNumber).join(", ")}`);
      const basePrices = [...new Set(rows.map((row) => row.basePrice).filter(Number.isFinite))];
      const categories = [...new Set(rows.map((row) => row.category).filter(Boolean))];
      if (basePrices.length > 1) product.errors.push(`base_price differs across CSV rows ${groupRowNumbers}`);
      if (categories.length > 1) product.errors.push(`category differs across CSV rows ${groupRowNumbers}`);
      const explicitId = ids[0] || "";
      if (explicitId) {
        product.existing = existingById.get(explicitId) || null;
        if (!product.existing) product.errors.push(`id on CSV row(s) ${groupRowNumbers} does not match a catalog product`);
      } else {
        const matches = existingByName.get(key) || [];
        if (matches.length > 1) product.errors.push(`product_name matches multiple catalog products (CSV rows ${groupRowNumbers}); include id`);
        else product.existing = matches[0] || null;
      }
      product.id = product.existing?.id || "";

      const noOptionRows = rows.filter((row) => !row.groupName && !row.optionName);
      const optionRows = rows.filter((row) => row.groupName || row.optionName);
      if (noOptionRows.length && optionRows.length) product.errors.push(`rows ${noOptionRows.map((row) => row.rowNumber).join(", ")} have no options but rows ${optionRows.map((row) => row.rowNumber).join(", ")} do; one product cannot mix both formats`);
      if (noOptionRows.length > 1) product.errors.push(`product without options is repeated on CSV rows ${noOptionRows.map((row) => row.rowNumber).join(", ")}`);
      const groupsByName = new Map();
      for (const row of optionRows) {
        const groupKey = row.groupName.trim().toLowerCase();
        if (!groupsByName.has(groupKey)) groupsByName.set(groupKey, []);
        groupsByName.get(groupKey).push(row);
      }
      for (const groupRows of groupsByName.values()) {
        const groupName = groupRows[0].groupName.trim();
        const duplicateOptions = new Map();
        for (const row of groupRows) {
          const optionKey = row.optionName.trim().toLowerCase();
          if (!duplicateOptions.has(optionKey)) duplicateOptions.set(optionKey, []);
          duplicateOptions.get(optionKey).push(row);
        }
        for (const duplicateRows of duplicateOptions.values()) {
          if (duplicateRows.length > 1) {
            product.errors.push(`duplicate option name in group “${groupName}” on CSV rows ${duplicateRows.map((row) => row.rowNumber).join(", ")}`);
          }
        }
        const defaultRows = groupRows.filter((row) => row.isDefault);
        if (defaultRows.length !== 1) {
          product.errors.push(`group “${groupName}” needs exactly one default; rows ${groupRows.map((row) => row.rowNumber).join(", ")} contain ${defaultRows.length}`);
        }
        product.groups.push({
          name: groupName,
          required: true,
          options: groupRows.map((row) => ({ name: row.optionName.trim(), extra_price: row.extraPrice, stock_qty: row.stockQty, is_default: row.isDefault })),
        });
      }
      if (product.existing) product.action = "Update";
      else product.action = "Add";
      csvImportProducts.push(product);
    }

    const duplicateIds = new Map();
    for (const row of csvImportPreview.filter((item) => item.id)) {
      const key = row.id.toLowerCase();
      if (!duplicateIds.has(key)) duplicateIds.set(key, new Set());
      duplicateIds.get(key).add(row.productName.trim().toLowerCase());
    }
    for (const [id, names] of duplicateIds) {
      if (names.size > 1) {
        for (const product of csvImportProducts.filter((item) => item.rows.some((row) => row.id.toLowerCase() === id))) {
          product.errors.push(`id is reused by different product names on CSV rows ${product.rows.map((row) => row.rowNumber).join(", ")}`);
        }
      }
    }

    const existingIds = [...new Set(csvImportProducts.map((product) => product.existing?.id).filter(Boolean))];
    if (existingIds.length) {
      const { data: oldGroups, error: optionReadError } = await client
        .from("product_option_groups")
        .select("product_id, name, required, product_options(id)")
        .in("product_id", existingIds);
      if (optionReadError) throw new Error(`Could not check existing options for replacement: ${optionReadError.message}`);
      const optionCounts = new Map();
      const oldRequiredByGroup = new Map();
      for (const group of oldGroups || []) {
        optionCounts.set(group.product_id, (optionCounts.get(group.product_id) || 0) + (group.product_options || []).length);
        oldRequiredByGroup.set(`${group.product_id}:${group.name.trim().toLowerCase()}`, Boolean(group.required));
      }
      for (const product of csvImportProducts) {
        product.replacementCount = optionCounts.get(product.existing?.id) || 0;
        if (product.existing && product.replacementCount > 0) product.action = "Replace options";
        for (const group of product.groups) {
          const key = `${product.existing?.id}:${group.name.trim().toLowerCase()}`;
          if (oldRequiredByGroup.has(key)) group.required = oldRequiredByGroup.get(key);
        }
        product.payload = {
          id: product.id || undefined,
          product_name: product.name,
          category: product.rows[0].category,
          base_price: product.rows[0].basePrice,
          icon: CATEGORY_ICONS[product.rows[0].category] || "ðŸ›’",
        };
      }
    } else {
      for (const product of csvImportProducts) {
        product.payload = {
          product_name: product.name,
          category: product.rows[0].category,
          base_price: product.rows[0].basePrice,
          icon: CATEGORY_ICONS[product.rows[0].category] || "ðŸ›’",
        };
      }
    }
    renderCsvPreview();
    const invalidProducts = csvImportProducts.filter((product) => product.errors.length).length;
    setCsvStatus(`Dry run complete: ${csvImportProducts.length - invalidProducts} valid product(s), ${invalidProducts} product(s) skipped for errors. No database changes have been made.`);
  } catch (error) {
    setCsvStatus(`Could not preview CSV: ${error.message}`);
  }
}

async function importValidCsvRows() {
  const readyProducts = csvImportProducts.filter((product) => product.errors.length === 0 && !product.imported && !product.importError);
  if (readyProducts.length === 0 || (csvImportProducts.some((product) => product.replacementCount > 0 && product.errors.length === 0) && !csvReplaceConfirm.checked)) return;
  importProductsCsvBtn.disabled = true;
  importProductsCsvBtn.textContent = "Importing...";
  let nextIndex = 0;
  const worker = async () => {
    while (nextIndex < readyProducts.length) {
      const product = readyProducts[nextIndex++];
      try {
        const { error } = await client.rpc("save_product_with_options", {
          p_product: product.payload,
          p_groups: product.groups,
        });
        if (error) throw error;
        product.imported = true;
      } catch (error) {
        product.importError = error.message || "Database save failed.";
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(3, readyProducts.length) }, worker));
    renderCsvPreview();
    const succeeded = readyProducts.filter((product) => product.imported).length;
    const failed = readyProducts.length - succeeded;
    setCsvStatus(`Import complete: ${succeeded} product(s) saved atomically; ${failed} product(s) had database errors. Invalid products were skipped.`);
    await loadProducts();
  } finally {
    importProductsCsvBtn.textContent = "Import valid rows";
    importProductsCsvBtn.disabled = true;
  }
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2600);
}

function showAlert(message, type = "error") {
  globalAlert.textContent = message;
  globalAlert.className = `alert ${type === "success" ? "alert-success" : "alert-error"}`;
  globalAlert.hidden = false;
}

function clearAlert() {
  globalAlert.textContent = "";
  globalAlert.hidden = true;
}

function getSafeImageUrl(url) {
  if (typeof url !== "string" || !url.trim()) {
    return "";
  }
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
  } catch (error) {
    return "";
  }
}

function generateStoragePath(file) {
  const extMap = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };
  const ext = extMap[file.type] || "jpg";
  const uniqueId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `products/${Date.now()}-${uniqueId}.${ext}`;
}

function revokePreviewUrl() {
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }
}

function setImagePreview(src) {
  if (src) {
    imagePreview.src = src;
    imagePreview.hidden = false;
    imagePreviewPlaceholder.hidden = true;
    removeImageBtn.hidden = false;
  } else {
    imagePreview.removeAttribute("src");
    imagePreview.hidden = true;
    imagePreviewPlaceholder.hidden = false;
    removeImageBtn.hidden = true;
  }
}

function updateStats() {
  const total = products.length;
  const inStock = products.filter((p) => p.available).length;
  const outOfStock = total - inStock;
  const newOrders = orders.filter((o) => o.status === "New").length;

  statTotalProducts.textContent = String(total);
  statInStock.textContent = String(inStock);
  statOutOfStock.textContent = String(outOfStock);
  statNewOrders.textContent = String(newOrders);

  newOrdersBadge.textContent = String(newOrders);
  newOrdersBadge.hidden = newOrders === 0;
}

// ---------- Tabs ----------
function switchTab(tabName) {
  for (const btn of tabButtons) {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle("is-active", isActive);
    btn.setAttribute("aria-pressed", String(isActive));
  }
  for (const [name, panel] of Object.entries(tabPanels)) {
    panel.hidden = name !== tabName;
  }
}

// ---------- Storage image helpers ----------
function validateImageFile(file) {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    return "Please choose a JPEG, PNG, or WebP image.";
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return "Image is too large. Maximum allowed size is 2 MB.";
  }
  return "";
}

async function uploadProductImage(file) {
  const path = generateStoragePath(file);
  const { error: uploadError } = await client.storage
    .from(STORAGE_BUCKET)
    .upload(path, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Image upload failed: ${uploadError.message}`);
  }

  const { data } = client.storage.from(STORAGE_BUCKET).getPublicUrl(path);
  return {
    image_path: path,
    image_url: data && data.publicUrl ? data.publicUrl : "",
  };
}

async function deleteStorageImage(path) {
  if (!path) {
    return;
  }
  await client.storage.from(STORAGE_BUCKET).remove([path]);
}

// ---------- Products CRUD ----------
function showProductFormError(message) {
  if (!productFormAlert) {
    showAlert(message);
    return;
  }
  productFormAlert.textContent = message;
  productFormAlert.hidden = false;
}

function clearProductFormError() {
  if (!productFormAlert) {
    return;
  }
  productFormAlert.textContent = "";
  productFormAlert.hidden = true;
}

function isMissingPackageSizeColumn(error) {
  if (!error) {
    return false;
  }
  const msg = String(error.message || "").toLowerCase();
  const code = String(error.code || "");
  return msg.includes("package_size") && (code === "42703" || code === "PGRST204" || msg.includes("column"));
}

function openProductModal() {
  if (productModal) {
    productModal.hidden = false;
  }
  if (typeof productNameInput.focus === "function") {
    productNameInput.focus();
  }
}

function closeProductModal() {
  resetProductForm();
  if (productModal) {
    productModal.hidden = true;
  }
}

function getFilteredAdminProducts() {
  const query = productSearchQuery.trim().toLowerCase();

  return products.filter((product) => {
    if (productCategoryFilter !== "All" && product.category !== productCategoryFilter) {
      return false;
    }
    if (productStatusFilter === "published" && !product.available) {
      return false;
    }
    if (productStatusFilter === "Unpublished" && product.available) {
      return false;
    }
    if (!query) {
      return true;
    }
    return (
      String(product.name || "").toLowerCase().includes(query) ||
      String(product.description || "").toLowerCase().includes(query) ||
      String(product.category || "").toLowerCase().includes(query) ||
      String(product.package_size || "").toLowerCase().includes(query)
    );
  });
}

async function loadProducts() {
  const { data, error } = await client
    .from("products")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    showAlert(`Could not load products: ${error.message}`);
    return;
  }

  products = data || [];
  renderProducts();
  updateStats();
}

function resetProductForm() {
  editingProduct = null;
  selectedFile = null;
  clearExistingImage = false;
  clearProductFormError();
  revokePreviewUrl();
  productForm.reset();
  productIdInput.value = "";
  if (productSizeInput) {
    productSizeInput.value = "";
  }
  productAvailableInput.checked = true;
  productStockInput.value = "0";
  productFormTitle.textContent = "Add New Product";
  saveProductBtn.textContent = "Save Product";
  setImagePreview("");
}

function startAddProduct() {
  resetProductForm();
  optionGroupsEditor.replaceChildren();
  renderOptionPricePreview();
  openProductModal();
}

async function startEditProduct(product) {
  editingProduct = product;
  selectedFile = null;
  clearExistingImage = false;
  clearProductFormError();
  revokePreviewUrl();
  productImageInput.value = "";

  productIdInput.value = product.id;
  productNameInput.value = product.name;
  productPriceInput.value = String(product.price);
  if (productSizeInput) {
    productSizeInput.value = product.package_size || "";
  }
  productStockInput.value = String(product.stock_quantity || 0);
  productCategoryInput.value = product.category;
  productDescInput.value = product.description || "";
  productAvailableInput.checked = Boolean(product.available);

  setImagePreview(getSafeImageUrl(product.image_url));

  productFormTitle.textContent = `Edit: ${product.name}`;
  saveProductBtn.textContent = "Update Product";
  optionGroupsEditor.replaceChildren();
  try {
    const { data, error } = await client
      .from("product_option_groups")
      .select("id, name, required, sort_order, product_options(id, name, extra_price, stock_qty, is_default, sort_order)")
      .eq("product_id", product.id)
      .order("sort_order", { ascending: true });
    if (error) throw error;
    for (const group of data || []) addOptionGroupEditor({
      name: group.name,
      required: group.required,
      options: (group.product_options || []).sort((a, b) => a.sort_order - b.sort_order),
    });
  } catch (error) {
    showProductFormError(`Could not load product options: ${error.message}`);
  }
  renderOptionPricePreview();
  openProductModal();
}

function addOptionRow(rows, option = {}, groupIndex = 0) {
  const row = document.createElement("div");
  row.className = "option-row";

  const defaultInput = document.createElement("input");
  defaultInput.className = "option-default";
  defaultInput.type = "radio";
  defaultInput.name = `option-default-${groupIndex}`;
  defaultInput.setAttribute("aria-label", "Default option");
  defaultInput.title = "Make this the default choice";
  defaultInput.checked = Boolean(option.is_default);

  const nameField = document.createElement("div");
  nameField.className = "field";
  const nameLabel = document.createElement("label");
  nameLabel.textContent = "Option name";
  const nameInput = document.createElement("input");
  nameInput.className = "option-name";
  nameInput.maxLength = 100;
  nameInput.placeholder = "e.g. Mango";
  nameInput.value = option.name || "";
  nameField.append(nameLabel, nameInput);

  const priceField = document.createElement("div");
  priceField.className = "field";
  const priceLabel = document.createElement("label");
  priceLabel.textContent = "Extra price (KSh)";
  const priceInput = document.createElement("input");
  priceInput.className = "option-extra-price";
  priceInput.type = "number";
  priceInput.min = "0";
  priceInput.step = "1";
  priceInput.value = String(option.extra_price || 0);
  priceField.append(priceLabel, priceInput);

  const stockField = document.createElement("div");
  stockField.className = "field stock-field";
  const stockLabel = document.createElement("label");
  stockLabel.textContent = "Stock (blank = unlimited)";
  const stockInput = document.createElement("input");
  stockInput.className = "option-stock";
  stockInput.type = "number";
  stockInput.min = "0";
  stockInput.step = "1";
  stockInput.placeholder = "Unlimited";
  stockInput.value = option.stock_qty === null || option.stock_qty === undefined ? "" : String(option.stock_qty);
  stockField.append(stockLabel, stockInput);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "option-remove";
  remove.dataset.action = "remove-option";
  remove.setAttribute("aria-label", "Remove option");
  remove.textContent = "×";

  row.append(defaultInput, nameField, priceField, stockField, remove);
  rows.append(row);
  if (!rows.querySelector(".option-default:checked")) defaultInput.checked = true;
}

function addOptionGroupEditor(group = {}) {
  const groupIndex = optionGroupSerial++;
  const card = document.createElement("section");
  card.className = "option-group-editor";
  card.dataset.groupIndex = String(groupIndex);

  const head = document.createElement("div");
  head.className = "option-group-editor-head";
  const nameField = document.createElement("div");
  nameField.className = "field";
  const label = document.createElement("label");
  label.textContent = "Group name";
  const nameInput = document.createElement("input");
  nameInput.className = "option-group-name";
  nameInput.maxLength = 80;
  nameInput.placeholder = "e.g. Flavour";
  nameInput.value = group.name || "";
  nameField.append(label, nameInput);

  const requiredLabel = document.createElement("label");
  requiredLabel.className = "option-group-required";
  const requiredInput = document.createElement("input");
  requiredInput.className = "option-group-required-input";
  requiredInput.type = "checkbox";
  requiredInput.checked = group.required !== false;
  requiredLabel.append(requiredInput, document.createTextNode("Required"));

  const removeGroup = document.createElement("button");
  removeGroup.type = "button";
  removeGroup.className = "btn btn-light btn-sm";
  removeGroup.dataset.action = "remove-group";
  removeGroup.textContent = "Remove group";
  head.append(nameField, requiredLabel, removeGroup);

  const rows = document.createElement("div");
  rows.className = "option-rows";
  for (const option of group.options || []) addOptionRow(rows, option, groupIndex);
  if (rows.children.length === 0) addOptionRow(rows, { is_default: true }, groupIndex);

  const actions = document.createElement("div");
  actions.className = "option-group-actions";
  const defaultHint = document.createElement("span");
  defaultHint.className = "muted-small";
  defaultHint.textContent = "◉ marks the default option. One default is required.";
  const addOption = document.createElement("button");
  addOption.type = "button";
  addOption.className = "btn btn-secondary btn-sm";
  addOption.dataset.action = "add-option";
  addOption.textContent = "Add option";
  actions.append(defaultHint, addOption);

  card.append(head, rows, actions);
  optionGroupsEditor.append(card);
  return card;
}

function collectOptionGroups() {
  return [...optionGroupsEditor.querySelectorAll(".option-group-editor")].map((card) => ({
    name: card.querySelector(".option-group-name").value.trim(),
    required: card.querySelector(".option-group-required-input").checked,
    options: [...card.querySelectorAll(".option-row")].map((row) => ({
      name: row.querySelector(".option-name").value.trim(),
      extra_price: Number(row.querySelector(".option-extra-price").value || 0),
      stock_qty: row.querySelector(".option-stock").value.trim() === "" ? null : Number(row.querySelector(".option-stock").value),
      is_default: row.querySelector(".option-default").checked,
    })),
  }));
}

function renderOptionPricePreview() {
  const basePrice = Number(productPriceInput.value);
  optionPricePreview.replaceChildren();
  const groups = collectOptionGroups().filter((group) => group.options.some((option) => option.name));
  const heading = document.createElement("h4");
  heading.textContent = "Combination price preview";
  optionPricePreview.append(heading);
  if (!Number.isFinite(basePrice) || basePrice < 0) {
    optionPricePreview.append(document.createTextNode("Enter a valid base price to preview totals."));
    return;
  }
  let combinations = [{ labels: [], total: basePrice }];
  for (const group of groups) {
    const choices = group.options.filter((option) => option.name).map((option) => ({
      label: `${group.name || "Group"}: ${option.name}`,
      extra: Number.isFinite(option.extra_price) ? option.extra_price : 0,
    }));
    if (!group.required) choices.unshift({ label: `${group.name || "Group"}: no selection`, extra: 0 });
    combinations = combinations.flatMap((combo) => choices.map((choice) => ({
      labels: [...combo.labels, choice.label], total: combo.total + choice.extra,
    }))).slice(0, 40);
  }
  const list = document.createElement("ul");
  for (const combo of combinations) {
    const item = document.createElement("li");
    const defaultChoice = combo.labels.length === 0 ? "Base price" : combo.labels.join(" + ");
    item.textContent = `${defaultChoice}: ${formatKsh(combo.total)}`;
    list.append(item);
  }
  optionPricePreview.append(list);
  if (groups.length && groups.reduce((count, group) => count * (group.options.length + (group.required ? 0 : 1)), 1) > 40) {
    const note = document.createElement("p");
    note.className = "option-price-preview-note";
    note.textContent = "Showing the first 40 combinations.";
    optionPricePreview.append(note);
  }
  if (groups.length === 0) {
    list.replaceChildren();
    const item = document.createElement("li");
    item.textContent = `Base price: ${formatKsh(basePrice)}`;
    list.append(item);
  }
}

function renderProducts() {
  productsList.replaceChildren();
  const filtered = getFilteredAdminProducts();
  const hasFilters =
    productSearchQuery.trim().length > 0 ||
    productCategoryFilter !== "All" ||
    productStatusFilter !== "All";

  if (adminResetFiltersBtn) {
    adminResetFiltersBtn.hidden = !hasFilters;
  }

  productCountLabel.textContent = hasFilters
    ? `Showing ${filtered.length} of ${products.length} ${products.length === 1 ? "product" : "products"}`
    : `${products.length} ${products.length === 1 ? "product" : "products"}`;

  productsEmpty.hidden = filtered.length > 0;
  if (productsEmptyText) {
    productsEmptyText.textContent = hasFilters
      ? "No products match your search or filters."
      : 'No products yet. Click "+ Add New Product" to add your first item.';
  }

  for (const product of filtered) {
    const card = document.createElement("article");
    card.className = "product-card-admin";

    const media = document.createElement("div");
    media.className = "product-card-media";
    const safeUrl = getSafeImageUrl(product.image_url);
    if (safeUrl) {
      const img = document.createElement("img");
      img.src = safeUrl;
      img.alt = product.name;
      img.loading = "lazy";
      img.addEventListener("error", () => {
        media.replaceChildren(
          document.createTextNode(product.icon || CATEGORY_ICONS[product.category] || "🛒"),
          statusBadge
        );
      });
      media.append(img);
    } else {
      media.textContent = product.icon || CATEGORY_ICONS[product.category] || "🛒";
    }

    const statusBadge = document.createElement("span");
    statusBadge.className = `badge product-card-status ${product.available ? "badge-green" : "badge-red"}`;
    statusBadge.textContent = product.available ? "Published" : "Unpublished";
    media.append(statusBadge);

    const body = document.createElement("div");
    body.className = "product-card-body";

    const titleWrap = document.createElement("div");
    const title = document.createElement("strong");
    title.className = "product-card-title";
    title.textContent = product.name;
    titleWrap.append(title);

    if (product.package_size) {
      const sizeTag = document.createElement("span");
      sizeTag.className = "product-card-size";
      sizeTag.textContent = product.package_size;
      titleWrap.append(sizeTag);
    }

    const desc = document.createElement("p");
    desc.className = "product-card-desc";
    desc.textContent = product.description || "No description provided.";

    const meta = document.createElement("div");
    meta.className = "product-card-meta";
    const price = document.createElement("span");
    price.className = "product-card-price";
    price.textContent = formatKsh(product.price);

    const rightMeta = document.createElement("span");
    rightMeta.className = "muted-small";
    rightMeta.textContent = `${product.category} · Stock: ${product.stock_quantity || 0}`;
    meta.append(price, rightMeta);

    const actions = document.createElement("div");
    actions.className = "product-card-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-secondary btn-sm";
    editBtn.dataset.action = "edit";
    editBtn.dataset.id = product.id;
    editBtn.textContent = "Edit";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "btn btn-light btn-sm";
    toggleBtn.dataset.action = "toggle";
    toggleBtn.dataset.id = product.id;
    toggleBtn.textContent = product.available ? "Unpublish" : "Publish";

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger btn-sm";
    deleteBtn.dataset.action = "delete";
    deleteBtn.dataset.id = product.id;
    deleteBtn.textContent = "Delete";

    actions.append(editBtn, toggleBtn, deleteBtn);
    body.append(titleWrap, desc, meta, actions);
    card.append(media, body);
    productsList.append(card);
  }
}

async function handleProductSubmit(event) {
  event.preventDefault();
  clearAlert();
  clearProductFormError();

  const name = productNameInput.value.trim();
  const price = Number(productPriceInput.value);
  const packageSize = productSizeInput ? productSizeInput.value.trim() : "";
  const stockQty = Number(productStockInput.value || 0);
  const category = productCategoryInput.value;
  const description = productDescInput.value.trim();
  const available = productAvailableInput.checked;
  const optionGroups = collectOptionGroups();

  if (!name) {
    showProductFormError("Product name is required.");
    return;
  }
  if (productPriceInput.value.trim() === "" || !Number.isFinite(price) || price < 0) {
    showProductFormError("Please enter a valid price in KSh.");
    return;
  }
  if (!Number.isInteger(stockQty) || stockQty < 0) {
    showProductFormError("Stock quantity must be a whole number (0 or higher).");
    return;
  }
  const groupNames = new Set();
  for (const group of optionGroups) {
    const normalizedGroupName = group.name.toLowerCase();
    if (!group.name || groupNames.has(normalizedGroupName)) {
      showProductFormError("Give every option group a unique name.");
      return;
    }
    groupNames.add(normalizedGroupName);
    if (group.options.length === 0 || group.options.some((option) => !option.name)) {
      showProductFormError(`Add a name for each option in “${group.name}”.`);
      return;
    }
    const optionNames = new Set();
    for (const option of group.options) {
      const normalizedOptionName = option.name.toLowerCase();
      if (optionNames.has(normalizedOptionName)) {
        showProductFormError(`Option names in “${group.name}” must be unique.`);
        return;
      }
      optionNames.add(normalizedOptionName);
      if (!Number.isInteger(option.extra_price) || option.extra_price < 0 ||
          (option.stock_qty !== null && (!Number.isInteger(option.stock_qty) || option.stock_qty < 0))) {
        showProductFormError(`Prices and stock in “${group.name}” must be whole numbers of 0 or more.`);
        return;
      }
    }
    if (group.options.filter((option) => option.is_default).length !== 1) {
      showProductFormError(`Choose exactly one default option in “${group.name}”.`);
      return;
    }
  }

  saveProductBtn.disabled = true;
  saveProductBtn.textContent = "Saving...";

  let uploadedImage = null;
  const previousPath = editingProduct ? editingProduct.image_path : "";

  try {
    if (selectedFile) {
      uploadedImage = await uploadProductImage(selectedFile);
    }

    const payload = {
      name,
      price,
      package_size: packageSize,
      stock_quantity: stockQty,
      category,
      description,
      available,
      icon: CATEGORY_ICONS[category] || "🛒",
    };

    if (uploadedImage) {
      payload.image_url = uploadedImage.image_url;
      payload.image_path = uploadedImage.image_path;
    } else if (clearExistingImage) {
      payload.image_url = null;
      payload.image_path = null;
    }

    let savedProductId = editingProduct?.id || null;
    if (editingProduct) {
      const { error } = await client
        .from("products")
        .update(payload)
        .eq("id", editingProduct.id);

      if (error) {
        if (uploadedImage) {
          await deleteStorageImage(uploadedImage.image_path);
        }
        throw error;
      }

      if ((uploadedImage || clearExistingImage) && previousPath) {
        await deleteStorageImage(previousPath);
      }

      showToast(`Updated "${name}"`);
    } else {
      const { data, error } = await client.from("products").insert(payload).select("id").single();

      if (error) {
        if (uploadedImage) {
          await deleteStorageImage(uploadedImage.image_path);
        }
        throw error;
      }

      savedProductId = data.id;

      showToast(`Added "${name}"`);
    }

    const { error: optionsError } = await client.rpc("save_product_option_groups", {
      p_product_id: savedProductId,
      p_groups: optionGroups,
    });
    if (optionsError) {
      throw new Error(`Product saved, but its options were not saved: ${optionsError.message}`);
    }

    closeProductModal();
    await loadProducts();
  } catch (err) {
    if (isMissingPackageSizeColumn(err)) {
      showProductFormError(
        "Database update needed: run supabase/migrations/20261219_add_package_size.sql in Supabase SQL Editor to enable package_size."
      );
    } else {
      showProductFormError(err.message || "Failed to save product.");
    }
  } finally {
    saveProductBtn.disabled = false;
    saveProductBtn.textContent = editingProduct ? "Update Product" : "Save Product";
  }
}

async function toggleProductAvailability(product) {
  clearAlert();
  const nextState = !product.available;
  const { error } = await client
    .from("products")
    .update({ available: nextState })
    .eq("id", product.id);

  if (error) {
    showAlert(`Could not update stock status: ${error.message}`);
    return;
  }

  showToast(`"${product.name}" ${nextState ? "published to shop" : "unpublished (hidden from shop)"}`);
  await loadProducts();
}

async function deleteProduct(product) {
  const confirmed = window.confirm(
    `Delete "${product.name}"? This will remove it from your shop.`
  );
  if (!confirmed) {
    return;
  }

  clearAlert();
  const { error } = await client.from("products").delete().eq("id", product.id);
  if (error) {
    showAlert(`Could not delete product: ${error.message}`);
    return;
  }

  if (product.image_path) {
    await deleteStorageImage(product.image_path);
  }

  if (editingProduct && editingProduct.id === product.id) {
    resetProductForm();
  }

  showToast(`Deleted "${product.name}"`);
  await loadProducts();
}

// ---------- Orders ----------
async function loadOrders() {
  const { data, error } = await client
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    showAlert(`Could not load orders: ${error.message}`);
    return;
  }

  orders = data || [];
  renderOrders();
  updateStats();
}

function renderOrders() {
  ordersTbody.replaceChildren();
  const filtered =
    activeOrderFilter === "All"
      ? orders
      : orders.filter((order) => order.status === activeOrderFilter);

  ordersEmpty.hidden = filtered.length > 0;

  for (const order of filtered) {
    const tr = document.createElement("tr");

    // Customer & address
    const tdCustomer = document.createElement("td");
    const nameStrong = document.createElement("strong");
    nameStrong.textContent = order.customer_name;
    tdCustomer.append(nameStrong);
    if (order.delivery_address) {
      const addr = document.createElement("span");
      addr.className = "order-address";
      addr.textContent = order.delivery_address;
      tdCustomer.append(addr);
    }

    // Phone
    const tdPhone = document.createElement("td");
    const phoneLink = document.createElement("a");
    phoneLink.href = `tel:${order.customer_phone.replace(/[^\d+]/g, "")}`;
    phoneLink.textContent = order.customer_phone;
    tdPhone.append(phoneLink);

    // Items
    const tdItems = document.createElement("td");
    const ul = document.createElement("ul");
    ul.className = "order-items-mini";
    const items = Array.isArray(order.items) ? order.items : [];
    for (const item of items) {
      const li = document.createElement("li");
      li.textContent = `${item.qty} x ${item.name} (${formatKsh(item.line_total)})`;
      ul.append(li);
    }
    tdItems.append(ul);

    // Total
    const tdTotal = document.createElement("td");
    const totalStrong = document.createElement("strong");
    totalStrong.textContent = formatKsh(order.total);
    tdTotal.append(totalStrong);
    if (Number(order.delivery_fee) > 0) {
      const feeNote = document.createElement("span");
      feeNote.className = "order-address";
      feeNote.textContent = `Incl. ${formatKsh(order.delivery_fee)} delivery`;
      tdTotal.append(feeNote);
    }

    // Date
    const tdDate = document.createElement("td");
    tdDate.textContent = formatDate(order.created_at);

    // Payment status
    const tdPayment = document.createElement("td");
    const payMethod = document.createElement("div");
    payMethod.textContent = order.payment_method || "Pay on Delivery";
    const payBadge = document.createElement("span");
    const payStatus = order.payment_status || "pending";
    payBadge.className = `badge ${payStatus === "verified" ? "badge-green" : payStatus === "failed" ? "badge-red" : "badge-amber"}`;
    payBadge.textContent = payStatus;
    tdPayment.append(payMethod, payBadge);

    // Status selector
    const tdStatus = document.createElement("td");
    const select = document.createElement("select");
    select.dataset.orderId = order.id;
    select.setAttribute("aria-label", `Order status for ${order.customer_name}`);
    for (const status of ORDER_STATUSES) {
      const opt = document.createElement("option");
      opt.value = status;
      opt.textContent = status;
      opt.selected = order.status === status;
      select.append(opt);
    }
    tdStatus.append(select);

    tr.append(tdCustomer, tdPhone, tdItems, tdTotal, tdDate, tdPayment, tdStatus);
    ordersTbody.append(tr);
  }
}

async function updateOrderStatus(orderId, newStatus) {
  clearAlert();
  const { error } = await client
    .from("orders")
    .update({ status: newStatus })
    .eq("id", orderId);

  if (error) {
    showAlert(`Could not update order status: ${error.message}`);
    await loadOrders();
    return;
  }

  const target = orders.find((o) => o.id === orderId);
  if (target) {
    target.status = newStatus;
  }
  updateStats();
  renderOrders();
  showToast(`Order marked "${newStatus}"`);
}

// ---------- Announcements ----------
async function loadAnnouncements() {
  const { data, error } = await client
    .from("announcements")
    .select("*")
    .order("updated_at", { ascending: false });

  if (error) {
    showAlert(`Could not load announcements: ${error.message}`);
    return;
  }

  announcements = data || [];
  renderAnnouncements();
}

function resetAnnouncementForm() {
  announcementForm.reset();
  announcementIdInput.value = "";
  announcementActiveInput.checked = true;
  announcementFormTitle.textContent = "New Announcement";
  saveAnnouncementBtn.textContent = "Save Announcement";
  cancelAnnouncementBtn.hidden = true;
}

function renderAnnouncements() {
  announcementsList.replaceChildren();
  announcementsEmpty.hidden = announcements.length > 0;

  for (const item of announcements) {
    const card = document.createElement("div");
    card.className = "announcement-card";

    const top = document.createElement("div");
    top.className = "announcement-top";

    const badge = document.createElement("span");
    badge.className = `badge ${item.active ? "badge-green" : "badge-grey"}`;
    badge.textContent = item.active ? "Visible on shop" : "Hidden";

    const updated = document.createElement("span");
    updated.className = "muted-small";
    updated.textContent = formatDate(item.updated_at);

    top.append(badge, updated);

    const msg = document.createElement("p");
    msg.className = "announcement-msg";
    msg.textContent = item.message;

    const actions = document.createElement("div");
    actions.className = "product-row-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-secondary btn-sm";
    editBtn.dataset.action = "edit";
    editBtn.dataset.id = item.id;
    editBtn.textContent = "Edit";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "btn btn-light btn-sm";
    toggleBtn.dataset.action = "toggle";
    toggleBtn.dataset.id = item.id;
    toggleBtn.textContent = item.active ? "Hide" : "Show";

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger btn-sm";
    deleteBtn.dataset.action = "delete";
    deleteBtn.dataset.id = item.id;
    deleteBtn.textContent = "Delete";

    actions.append(editBtn, toggleBtn, deleteBtn);
    card.append(top, msg, actions);
    announcementsList.append(card);
  }
}

async function handleAnnouncementSubmit(event) {
  event.preventDefault();
  clearAlert();

  const id = announcementIdInput.value;
  const message = announcementMessageInput.value.trim();
  const active = announcementActiveInput.checked;

  if (!message) {
    showAlert("Please enter announcement text.");
    return;
  }

  saveAnnouncementBtn.disabled = true;
  saveAnnouncementBtn.textContent = "Saving...";

  try {
    if (id) {
      const { error } = await client
        .from("announcements")
        .update({ message, active })
        .eq("id", id);
      if (error) {
        throw error;
      }
      showToast("Announcement updated");
    } else {
      const { error } = await client
        .from("announcements")
        .insert({ message, active });
      if (error) {
        throw error;
      }
      showToast("Announcement added");
    }

    resetAnnouncementForm();
    await loadAnnouncements();
  } catch (err) {
    showAlert(err.message || "Could not save announcement.");
  } finally {
    saveAnnouncementBtn.disabled = false;
    saveAnnouncementBtn.textContent = announcementIdInput.value
      ? "Update Announcement"
      : "Save Announcement";
  }
}

// ---------- Event listeners ----------
for (const btn of tabButtons) {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
}

productImageInput.addEventListener("change", () => {
  clearProductFormError();
  const file = productImageInput.files && productImageInput.files[0];
  if (!file) {
    return;
  }

  const errorMessage = validateImageFile(file);
  if (errorMessage) {
    showProductFormError(errorMessage);
    productImageInput.value = "";
    return;
  }

  selectedFile = file;
  clearExistingImage = false;
  revokePreviewUrl();
  previewObjectUrl = URL.createObjectURL(file);
  setImagePreview(previewObjectUrl);
});

removeImageBtn.addEventListener("click", () => {
  selectedFile = null;
  productImageInput.value = "";
  revokePreviewUrl();
  clearExistingImage = true;
  setImagePreview("");
});

if (addProductBtn) {
  addProductBtn.addEventListener("click", startAddProduct);
}
if (closeProductModalBtn) {
  closeProductModalBtn.addEventListener("click", closeProductModal);
}
if (productModal) {
  productModal.addEventListener("click", (event) => {
    if (event.target === productModal) {
      closeProductModal();
    }
  });
}
if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && productModal && !productModal.hidden) {
      closeProductModal();
    }
  });
}

if (productSearchInput) {
  productSearchInput.addEventListener("input", () => {
    productSearchQuery = productSearchInput.value;
    if (adminClearSearchBtn) {
      adminClearSearchBtn.hidden = productSearchQuery.length === 0;
    }
    renderProducts();
  });
}
if (adminClearSearchBtn) {
  adminClearSearchBtn.addEventListener("click", () => {
    productSearchQuery = "";
    productSearchInput.value = "";
    adminClearSearchBtn.hidden = true;
    renderProducts();
  });
}
if (adminCategoryFilter) {
  adminCategoryFilter.addEventListener("change", () => {
    productCategoryFilter = adminCategoryFilter.value;
    renderProducts();
  });
}
if (adminStatusFilter) {
  adminStatusFilter.addEventListener("change", () => {
    productStatusFilter = adminStatusFilter.value;
    renderProducts();
  });
}
if (adminResetFiltersBtn) {
  adminResetFiltersBtn.addEventListener("click", () => {
    productSearchQuery = "";
    productCategoryFilter = "All";
    productStatusFilter = "All";
    if (productSearchInput) {
      productSearchInput.value = "";
    }
    if (adminClearSearchBtn) {
      adminClearSearchBtn.hidden = true;
    }
    if (adminCategoryFilter) {
      adminCategoryFilter.value = "All";
    }
    if (adminStatusFilter) {
      adminStatusFilter.value = "All";
    }
    renderProducts();
  });
}

productForm.addEventListener("submit", handleProductSubmit);
addOptionGroupBtn.addEventListener("click", () => {
  const card = addOptionGroupEditor();
  renderOptionPricePreview();
  card.scrollIntoView({
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    block: "nearest",
  });
});
optionGroupsEditor.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const card = button.closest(".option-group-editor");
  if (button.dataset.action === "remove-group") {
    card.remove();
  } else if (button.dataset.action === "add-option") {
    addOptionRow(card.querySelector(".option-rows"), { is_default: false }, Number(card.dataset.groupIndex));
  } else if (button.dataset.action === "remove-option") {
    const rows = button.closest(".option-rows");
    const wasDefault = button.closest(".option-row").querySelector(".option-default").checked;
    button.closest(".option-row").remove();
    if (rows.children.length === 0) {
      addOptionRow(rows, { is_default: true }, Number(card.dataset.groupIndex));
    } else if (wasDefault) {
      rows.querySelector(".option-default").checked = true;
    }
  }
  renderOptionPricePreview();
});
optionGroupsEditor.addEventListener("input", renderOptionPricePreview);
optionGroupsEditor.addEventListener("change", renderOptionPricePreview);
productPriceInput.addEventListener("input", renderOptionPricePreview);
cancelEditBtn.addEventListener("click", closeProductModal);
refreshProductsBtn.addEventListener("click", loadProducts);
exportProductsCsvBtn.addEventListener("click", exportProductsCsv);
downloadProductsTemplateBtn.addEventListener("click", downloadProductsCsvTemplate);
productsCsvFile.addEventListener("change", () => previewProductsCsv(productsCsvFile.files?.[0]));
importProductsCsvBtn.addEventListener("click", importValidCsvRows);
csvReplaceConfirm.addEventListener("change", renderCsvPreview);

productsList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action][data-id]");
  if (!button) {
    return;
  }
  const product = products.find((p) => p.id === button.dataset.id);
  if (!product) {
    return;
  }
  if (button.dataset.action === "edit") {
    startEditProduct(product);
  } else if (button.dataset.action === "toggle") {
    toggleProductAvailability(product);
  } else if (button.dataset.action === "delete") {
    deleteProduct(product);
  }
});

orderFilterBar.addEventListener("click", (event) => {
  const pill = event.target.closest("button[data-status]");
  if (!pill) {
    return;
  }
  activeOrderFilter = pill.dataset.status;
  for (const el of orderFilterBar.querySelectorAll(".filter-pill")) {
    el.classList.toggle("is-active", el === pill);
  }
  renderOrders();
});

ordersTbody.addEventListener("change", (event) => {
  const select = event.target.closest("select[data-order-id]");
  if (!select) {
    return;
  }
  updateOrderStatus(select.dataset.orderId, select.value);
});

refreshOrdersBtn.addEventListener("click", loadOrders);

announcementForm.addEventListener("submit", handleAnnouncementSubmit);
cancelAnnouncementBtn.addEventListener("click", resetAnnouncementForm);
refreshAnnouncementsBtn.addEventListener("click", loadAnnouncements);

announcementsList.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action][data-id]");
  if (!button) {
    return;
  }
  const item = announcements.find((a) => a.id === button.dataset.id);
  if (!item) {
    return;
  }

  if (button.dataset.action === "edit") {
    announcementIdInput.value = item.id;
    announcementMessageInput.value = item.message;
    announcementActiveInput.checked = Boolean(item.active);
    announcementFormTitle.textContent = "Edit Announcement";
    saveAnnouncementBtn.textContent = "Update Announcement";
    cancelAnnouncementBtn.hidden = false;
    announcementForm.scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (button.dataset.action === "toggle") {
    const { error } = await client
      .from("announcements")
      .update({ active: !item.active })
      .eq("id", item.id);
    if (error) {
      showAlert(`Could not update announcement: ${error.message}`);
      return;
    }
    showToast(item.active ? "Announcement hidden" : "Announcement shown");
    await loadAnnouncements();
  } else if (button.dataset.action === "delete") {
    if (!window.confirm("Delete this announcement?")) {
      return;
    }
    const { error } = await client.from("announcements").delete().eq("id", item.id);
    if (error) {
      showAlert(`Could not delete announcement: ${error.message}`);
      return;
    }
    showToast("Announcement deleted");
    await loadAnnouncements();
  }
});

logoutBtn.addEventListener("click", async () => {
  await client.auth.signOut();
  window.location.replace("admin-login.html");
});

// ---------- Auth Guard & Initialization ----------
async function init() {
  if (!client) {
    authGateText.textContent =
      "Supabase is not configured yet. Fill in config.js first, then refresh.";
    return;
  }

  try {
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    if (sessionError || !sessionData || !sessionData.session) {
      window.location.replace("admin-login.html");
      return;
    }

    const { data: isAdmin, error: roleError } = await client.rpc("is_admin");
    if (roleError || isAdmin !== true) {
      await client.auth.signOut();
      window.location.replace("admin-login.html");
      return;
    }

    adminEmailEl.textContent = sessionData.session.user.email || "";
    authGate.hidden = true;
    appShell.hidden = false;

    // Immediately redirect if the admin session ends in another tab or expires
    if (typeof client.auth.onAuthStateChange === "function") {
      client.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_OUT" || !session) {
          window.location.replace("admin-login.html");
        }
      });
    }

    await Promise.all([loadProducts(), loadOrders(), loadAnnouncements()]);
  } catch (err) {
    authGateText.textContent = "Failed to verify session. Check your connection and reload.";
  }
}

init();
