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

const CATEGORY_ICONS = {
  Breakfast: "🍳",
  Bakery: "🍞",
  "Dairy Products": "🥛",
  Snacks: "🍩",
  Drinks: "🍵",
  Groceries: "🛒",
  "Fresh Produce": "🥬",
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

// Products form & list
const productForm = document.getElementById("product-form");
const productFormTitle = document.getElementById("product-form-title");
const productIdInput = document.getElementById("product-id");
const productImageInput = document.getElementById("product-image");
const imagePreview = document.getElementById("image-preview");
const imagePreviewPlaceholder = document.getElementById("image-preview-placeholder");
const removeImageBtn = document.getElementById("remove-image-btn");
const productNameInput = document.getElementById("product-name");
const productPriceInput = document.getElementById("product-price");
const productStockInput = document.getElementById("product-stock");
const productCategoryInput = document.getElementById("product-category");
const productDescInput = document.getElementById("product-description");
const productAvailableInput = document.getElementById("product-available");
const saveProductBtn = document.getElementById("save-product-btn");
const cancelEditBtn = document.getElementById("cancel-edit-btn");
const refreshProductsBtn = document.getElementById("refresh-products");
const productsList = document.getElementById("products-list");
const productsEmpty = document.getElementById("products-empty");
const productCountLabel = document.getElementById("product-count-label");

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
let editingProduct = null;
let selectedFile = null;
let previewObjectUrl = null;
let clearExistingImage = false;
let toastTimer = null;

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
  revokePreviewUrl();
  productForm.reset();
  productIdInput.value = "";
  productAvailableInput.checked = true;
  productStockInput.value = "0";
  productFormTitle.textContent = "Add New Product";
  saveProductBtn.textContent = "Save Product";
  cancelEditBtn.hidden = true;
  setImagePreview("");
}

function startEditProduct(product) {
  editingProduct = product;
  selectedFile = null;
  clearExistingImage = false;
  revokePreviewUrl();
  productImageInput.value = "";

  productIdInput.value = product.id;
  productNameInput.value = product.name;
  productPriceInput.value = String(product.price);
  productStockInput.value = String(product.stock_quantity || 0);
  productCategoryInput.value = product.category;
  productDescInput.value = product.description || "";
  productAvailableInput.checked = Boolean(product.available);

  setImagePreview(getSafeImageUrl(product.image_url));

  productFormTitle.textContent = `Edit: ${product.name}`;
  saveProductBtn.textContent = "Update Product";
  cancelEditBtn.hidden = false;
  productForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderProducts() {
  productsList.replaceChildren();
  productCountLabel.textContent = `${products.length} ${products.length === 1 ? "product" : "products"}`;
  productsEmpty.hidden = products.length > 0;

  for (const product of products) {
    const row = document.createElement("div");
    row.className = "product-row";

    const thumb = document.createElement("div");
    thumb.className = "product-thumb";
    const safeUrl = getSafeImageUrl(product.image_url);
    if (safeUrl) {
      const img = document.createElement("img");
      img.src = safeUrl;
      img.alt = product.name;
      img.loading = "lazy";
      thumb.append(img);
    } else {
      thumb.textContent = product.icon || CATEGORY_ICONS[product.category] || "🛒";
    }

    const body = document.createElement("div");
    body.className = "product-row-body";

    const top = document.createElement("div");
    top.className = "product-row-top";

    const title = document.createElement("strong");
    title.textContent = product.name;

    const statusBadge = document.createElement("span");
    statusBadge.className = `badge ${product.available ? "badge-green" : "badge-red"}`;
    statusBadge.textContent = product.available ? "In Stock" : "Out of Stock";

    top.append(title, statusBadge);

    const meta = document.createElement("div");
    meta.className = "product-meta";
    const price = document.createElement("span");
    price.textContent = formatKsh(product.price);
    const cat = document.createElement("span");
    cat.textContent = product.category;
    const stock = document.createElement("span");
    stock.textContent = `Qty: ${product.stock_quantity || 0}`;
    meta.append(price, cat, stock);

    const actions = document.createElement("div");
    actions.className = "product-row-actions";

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
    toggleBtn.textContent = product.available ? "Mark Out of Stock" : "Mark In Stock";

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger btn-sm";
    deleteBtn.dataset.action = "delete";
    deleteBtn.dataset.id = product.id;
    deleteBtn.textContent = "Delete";

    actions.append(editBtn, toggleBtn, deleteBtn);
    body.append(top, meta, actions);
    row.append(thumb, body);
    productsList.append(row);
  }
}

async function handleProductSubmit(event) {
  event.preventDefault();
  clearAlert();

  const name = productNameInput.value.trim();
  const price = Number(productPriceInput.value);
  const stockQty = Number(productStockInput.value || 0);
  const category = productCategoryInput.value;
  const description = productDescInput.value.trim();
  const available = productAvailableInput.checked;

  if (!name) {
    showAlert("Product name is required.");
    return;
  }
  if (!Number.isFinite(price) || price < 0) {
    showAlert("Please enter a valid price in KSh.");
    return;
  }
  if (!Number.isInteger(stockQty) || stockQty < 0) {
    showAlert("Stock quantity must be a whole number (0 or higher).");
    return;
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
      const { error } = await client.from("products").insert(payload);

      if (error) {
        if (uploadedImage) {
          await deleteStorageImage(uploadedImage.image_path);
        }
        throw error;
      }

      showToast(`Added "${name}"`);
    }

    resetProductForm();
    await loadProducts();
  } catch (err) {
    showAlert(err.message || "Failed to save product.");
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

  showToast(`"${product.name}" marked ${nextState ? "In Stock" : "Out of Stock"}`);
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
  clearAlert();
  const file = productImageInput.files && productImageInput.files[0];
  if (!file) {
    return;
  }

  const errorMessage = validateImageFile(file);
  if (errorMessage) {
    showAlert(errorMessage);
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

productForm.addEventListener("submit", handleProductSubmit);
cancelEditBtn.addEventListener("click", resetProductForm);
refreshProductsBtn.addEventListener("click", loadProducts);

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

    await Promise.all([loadProducts(), loadOrders(), loadAnnouncements()]);
  } catch (err) {
    authGateText.textContent = "Failed to verify session. Check your connection and reload.";
  }
}

init();
