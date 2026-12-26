"use strict";

// ---------- Settings: change these for a different shop ----------
const PHONE = String(window.MTAANI_CONFIG?.whatsappNumber || "254736344356").replace(/\D/g, ""); // Country code first
const SHOP_NAME = "Mtaani Fresh";
const OPEN_HOUR = 6; // 6:00 am
const CLOSE_HOUR = 20; // 8:00 pm
const CLOSED_DAY = "Sun";
const TIME_ZONE = "Africa/Nairobi";
const STORAGE_KEY = "mtaani-fresh-order";

// ---------- Categories (matches planned Supabase categories) ----------
const CATEGORIES = [
  { name: "Breakfast", icon: "🍳", description: "Morning favourites" },
  { name: "Bakery", icon: "🍞", description: "Freshly baked daily" },
  { name: "Dairy Products", icon: "🥛", description: "Milk and essentials" },
  { name: "Snacks", icon: "🍩", description: "Warm bites & treats" },
  { name: "Drinks", label: "Beverages", icon: "🍵", description: "Tea, juice and soft drinks" },
  { name: "Groceries", icon: "🛒", description: "Pantry staples" },
  { name: "Fresh Produce", icon: "🥬", description: "Farm-fresh picks" },
  { name: "Cereals", label: "Cereals & Grains", icon: "🌾", description: "Rice, flour and porridge" },
  { name: "Legumes", icon: "🫘", description: "Beans, ndengu and peas" },
  { name: "Cosmetics", icon: "🧴", description: "Personal care" },
  { name: "Cooking Essentials", icon: "🧂", description: "Oil, salt and spices" },
  { name: "Canned Foods", icon: "🥫", description: "Tinned favourites" },
];

// ---------- Local starter catalog (same shape as future Supabase products table) ----------
// In Stage 3 this list will be replaced by a live query to Supabase.
const LOCAL_PRODUCTS = [
  {
    id: "mandazi",
    name: "Mandazi",
    description: "Soft and freshly fried every morning.",
    price: 10,
    category: "Snacks",
    image_url: "",
    image_path: "",
    available: true,
    stock_quantity: 80,
    icon: "🍩",
  },
  {
    id: "chapati",
    name: "Chapati",
    description: "Warm, soft and nicely layered.",
    price: 20,
    category: "Breakfast",
    image_url: "",
    image_path: "",
    available: true,
    stock_quantity: 60,
    icon: "🫓",
  },
  {
    id: "fresh-milk",
    name: "Fresh milk",
    description: "500 ml packet, chilled and fresh.",
    price: 60,
    category: "Dairy Products",
    image_url: "",
    image_path: "",
    available: true,
    stock_quantity: 35,
    icon: "🥛",
  },
  {
    id: "bread",
    name: "Bread",
    description: "Soft white loaf baked daily.",
    price: 65,
    category: "Bakery",
    image_url: "",
    image_path: "",
    available: true,
    stock_quantity: 25,
    icon: "🍞",
  },
  {
    id: "eggs",
    name: "Eggs",
    description: "Farm fresh eggs, sold per egg.",
    price: 15,
    category: "Breakfast",
    image_url: "",
    image_path: "",
    available: true,
    stock_quantity: 120,
    icon: "🥚",
  },
  {
    id: "tea",
    name: "Tea",
    description: "Spiced chai served hot and fresh.",
    price: 20,
    category: "Drinks",
    image_url: "",
    image_path: "",
    available: true,
    stock_quantity: 50,
    icon: "🍵",
  },
  {
    id: "cereals",
    name: "Cereals",
    description: "Set price, pack size and stock in the admin dashboard.",
    price: 0,
    category: "Groceries",
    image_url: "",
    image_path: "",
    available: false,
    stock_quantity: 0,
    icon: "🛒",
  },
];

// ---------- Page elements ----------
const categoryGrid = document.getElementById("category-grid");
const categoryFilters = document.getElementById("category-filters");
const productGrid = document.getElementById("product-grid");
const noResults = document.getElementById("no-results");
const resultsCount = document.getElementById("results-count");
const searchInput = document.getElementById("search-input");
const clearSearchBtn = document.getElementById("clear-search");
const resetFiltersBtn = document.getElementById("reset-filters");

const orderList = document.getElementById("order-list");
const cartSummary = document.getElementById("cart-summary");
const orderItemCount = document.getElementById("order-item-count");
const orderSubtotal = document.getElementById("order-subtotal");
const orderTotal = document.getElementById("order-total");
const emptyMessage = document.getElementById("empty-message");
const whatsappLink = document.getElementById("whatsapp-link");
const contactLink = document.getElementById("contact-whatsapp");
const clearButton = document.getElementById("clear-order");
const statusBadge = document.getElementById("open-status");
const cartBadges = document.querySelectorAll("[data-cart-count]");

const navToggle = document.getElementById("nav-toggle");
const navMenu = document.getElementById("nav-menu");
const toastEl = document.getElementById("toast");

// Announcement banner & online checkout (connected to Supabase when configured)
const announcementBanner = document.getElementById("announcement-banner");
const announcementText = document.getElementById("announcement-text");
const checkoutForm = document.getElementById("checkout-form");
const customerNameInput = document.getElementById("customer-name");
const customerPhoneInput = document.getElementById("customer-phone");
const deliveryAddressInput = document.getElementById("delivery-address");
const paymentMethodInput = document.getElementById("payment-method");
const placeOrderBtn = document.getElementById("place-order-btn");
const checkoutFeedback = document.getElementById("checkout-feedback");
const optionsDialog = document.getElementById("options-dialog");
const optionsForm = document.getElementById("options-form");
const optionsTitle = document.getElementById("options-title");
const optionsGroups = document.getElementById("options-groups");
const optionsPrice = document.getElementById("options-price");
let dialogProduct = null;
let optionsDialogReturnFocus = null;

const supabaseClient =
  typeof window !== "undefined" && typeof window.createMtaaniSupabaseClient === "function"
    ? window.createMtaaniSupabaseClient()
    : null;
const DELIVERY_FEE =
  typeof window !== "undefined" &&
  window.MTAANI_CONFIG &&
  Number.isFinite(Number(window.MTAANI_CONFIG.deliveryFeeKsh))
    ? Number(window.MTAANI_CONFIG.deliveryFeeKsh)
    : 100;

// ---------- App state ----------
let products = LOCAL_PRODUCTS.slice();
let activeCategory = "All";
let searchQuery = "";
let toastTimer = null;

// Cart stores configuration-specific lines. Prices always come from the active catalog.
const order = loadOrder();

// ---------- Formatting and helpers ----------
function formatKsh(amount) {
  return `KSh ${Number(amount).toLocaleString("en-KE")}`;
}

function getProductById(id) {
  return products.find((product) => product.id === id) || null;
}

function getProductByName(name) {
  const lower = String(name).trim().toLowerCase();
  return products.find((product) => product.name.toLowerCase() === lower) || null;
}

function cartLineKey(productId, optionIds = []) {
  return `${productId}::${[...optionIds].sort().join(",")}`;
}

function getOptionPrice(product, optionIds = []) {
  return Number(product.price) + (product.optionGroups || []).flatMap((group) => group.options || [])
    .filter((option) => optionIds.includes(option.id))
    .reduce((sum, option) => sum + Number(option.extra_price || 0), 0);
}

function getOptionLabels(product, optionIds = []) {
  return (product.optionGroups || []).flatMap((group) => group.options || [])
    .filter((option) => optionIds.includes(option.id))
    .map((option) => option.name);
}

function getSafeImageUrl(url) {
  if (typeof url !== "string" || !url.trim()) {
    return "";
  }
  const trimmed = url.trim();
  if (trimmed.startsWith("/") || trimmed.startsWith("./") || trimmed.startsWith("../")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
  } catch (error) {
    return "";
  }
}

function showToast(message) {
  if (!toastEl) {
    return;
  }
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2200);
}

// ---------- Cart persistence (backward compatible with legacy name-keyed format) ----------
function loadOrder() {
  const saved = new Map();
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (!raw || typeof raw !== "object") {
      return saved;
    }

    if (Array.isArray(raw)) {
      for (const line of raw) {
        if (!line || typeof line.productId !== "string" || !Number.isInteger(line.qty) || line.qty < 1) continue;
        const optionIds = Array.isArray(line.optionIds) ? line.optionIds.filter((id) => typeof id === "string") : [];
        saved.set(cartLineKey(line.productId, optionIds), { productId: line.productId, optionIds, qty: line.qty });
      }
      return saved;
    }

    for (const [key, value] of Object.entries(raw)) {
      // Previous format: { "<productId>": quantity }
      if (typeof value === "number" && Number.isInteger(value) && value > 0) {
        if (getProductById(key)) {
          saved.set(cartLineKey(key), { productId: key, optionIds: [], qty: value });
        }
        continue;
      }

      // Legacy format: { "<productName>": { price, qty } }
      if (value && typeof value === "object" && Number.isInteger(value.qty) && value.qty > 0) {
        const matched = getProductById(key) || getProductByName(key);
        if (matched) {
          saved.set(cartLineKey(matched.id), { productId: matched.id, optionIds: [], qty: value.qty });
        }
      }
    }
  } catch (error) {
    // Storage blocked or data damaged: start with an empty cart.
  }
  return saved;
}

function saveOrder() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...order.values()]));
  } catch (error) {
    // Storage blocked: the cart still works for this session.
  }
}

function getCartMetrics() {
  let totalItems = 0;
  let subtotal = 0;

  for (const line of order.values()) {
    const { productId, optionIds, qty } = line;
    const product = getProductById(productId);
    if (!product || !product.available) {
      continue;
    }
    totalItems += qty;
    subtotal += getOptionPrice(product, optionIds) * qty;
  }

  const hasAddress = deliveryAddressInput && deliveryAddressInput.value.trim().length > 0;
  const deliveryFee = totalItems > 0 && hasAddress ? DELIVERY_FEE : 0;

  return { totalItems, subtotal, deliveryFee, total: subtotal + deliveryFee };
}

function showCheckoutFeedback(message, type) {
  if (!checkoutFeedback) {
    return;
  }
  checkoutFeedback.textContent = message;
  checkoutFeedback.className = `checkout-feedback ${type === "success" ? "is-success" : "is-error"}`;
  checkoutFeedback.hidden = false;
}

function clearCheckoutFeedback() {
  if (!checkoutFeedback) {
    return;
  }
  checkoutFeedback.textContent = "";
  checkoutFeedback.hidden = true;
}

function buildMessage() {
  const { subtotal } = getCartMetrics();
  const lines = [`Hello ${SHOP_NAME}, I would like to order:`];
  for (const line of order.values()) {
    const { productId, optionIds, qty } = line;
    const product = getProductById(productId);
    if (!product || !product.available) {
      continue;
    }
    const labels = getOptionLabels(product, optionIds);
    lines.push(`- ${qty} x ${product.name}${labels.length ? ` (${labels.join(", ")})` : ""} — ${formatKsh(getOptionPrice(product, optionIds) * qty)}`);
  }
  lines.push(`Subtotal: ${formatKsh(subtotal)}`);
  lines.push("Delivery fee to be confirmed.");
  return lines.join("\n");
}

// ---------- Changing the cart ----------
function addItem(productId, optionIds = []) {
  const product = getProductById(productId);
  if (!product || !product.available) {
    return;
  }
  const key = cartLineKey(productId, optionIds);
  const line = order.get(key) || { productId, optionIds: [...optionIds], qty: 0 };
  line.qty += 1;
  order.set(key, line);
  saveOrder();
  renderCart();
  showToast(`${product.name} added to cart`);
}

function handleAddButton(productId) {
  const product = getProductById(productId);
  if (!product) return;
  if (product.optionGroups?.length) openOptionsDialog(product);
  else addItem(productId);
}

function changeQuantity(key, change) {
  const line = order.get(key);
  const current = line?.qty;
  if (!current) {
    return;
  }
  const next = current + change;
  if (next <= 0) {
    order.delete(key);
  } else {
    line.qty = next;
    order.set(key, line);
  }
  saveOrder();
  renderCart();
}

function removeItem(key) {
  const product = getProductById(order.get(key)?.productId);
  order.delete(key);
  saveOrder();
  renderCart();
  if (product) {
    showToast(`${product.name} removed from cart`);
  }
}

function openOptionsDialog(product) {
  optionsDialogReturnFocus = document.activeElement;
  dialogProduct = product;
  optionsTitle.textContent = `Choose ${product.name}`;
  optionsGroups.replaceChildren();
  for (const group of product.optionGroups || []) {
    const fieldset = document.createElement("fieldset");
    fieldset.className = "option-group";
    const legend = document.createElement("legend");
    legend.textContent = `${group.name}${group.required ? " *" : " (optional)"}`;
    fieldset.append(legend);
    for (const option of group.options || []) {
      const label = document.createElement("label");
      label.className = "option-choice";
      const input = document.createElement("input");
      input.type = group.required ? "radio" : "checkbox";
      input.name = `option-group-${group.id}`;
      input.value = option.id;
      input.dataset.extraPrice = String(option.extra_price || 0);
      input.checked = Boolean(option.is_default);
      input.required = Boolean(group.required);
      const text = document.createElement("span");
      text.textContent = `${option.name} (+${formatKsh(option.extra_price || 0)})`;
      label.append(input, text);
      fieldset.append(label);
    }
    optionsGroups.append(fieldset);
  }
  updateDialogPrice();
  optionsDialog.showModal();
  optionsGroups.querySelector("input:not(:disabled)")?.focus();
}

optionsDialog.addEventListener("close", () => {
  optionsDialogReturnFocus?.focus?.();
  optionsDialogReturnFocus = null;
  dialogProduct = null;
});
optionsDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  optionsDialog.close();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && optionsDialog.open) {
    event.preventDefault();
    optionsDialog.close();
  }
});

function updateDialogPrice() {
  if (!dialogProduct) return;
  const extra = [...optionsGroups.querySelectorAll("input:checked")]
    .reduce((sum, input) => sum + Number(input.dataset.extraPrice || 0), 0);
  optionsPrice.textContent = formatKsh(Number(dialogProduct.price) + extra);
}

optionsGroups.addEventListener("change", updateDialogPrice);
optionsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!dialogProduct) return;
  const selected = [...optionsGroups.querySelectorAll("input:checked")].map((input) => input.value);
  if ((dialogProduct.optionGroups || []).some((group) => group.required &&
      optionsGroups.querySelectorAll(`input[name="option-group-${CSS.escape(group.id)}"]:checked`).length !== 1)) return;
  addItem(dialogProduct.id, selected);
  optionsDialog.close();
});
document.getElementById("options-cancel").addEventListener("click", () => optionsDialog.close());

function clearOrder() {
  if (order.size === 0) {
    return;
  }
  order.clear();
  saveOrder();
  renderCart();
  showToast("Cart cleared");
}

// ---------- Rendering categories and filters ----------
// Some categories are stored under a shorter or older name in the database.
function getCategoryLabel(categoryName) {
  return CATEGORIES.find((category) => category.name === categoryName)?.label || categoryName;
}

function countProductsInCategory(categoryName) {
  return products.filter((product) => categoryMatches(product, categoryName)).length;
}

function categoryMatches(product, categoryName) {
  if (categoryName === "All") return true;
  const category = String(product.category || "").toLowerCase();
  if (categoryName === "Staples") return ["staples", "groceries", "breakfast"].includes(category);
  return category === String(categoryName).toLowerCase();
}

function renderCategories() {
  categoryGrid.replaceChildren();
  const categoryTiles = [
    ["Dairy Products", "Dairy Products", "photo-1550583724-b2692b85b150"],
    ["Bakery", "Bakery", "photo-1509440159596-0249088772ff"],
    ["Snacks", "Snacks", "photo-1761934051063-1b3ea9516ed7"],
    ["Staples", "Staples", "photo-1574323347407-f5e1ad6d020b"],
    ["Fresh Produce", "Fresh Produce", "photo-1540420773420-3366772f4999"],
    ["More Items", "All", "photo-1542838132-92c53300491e"],
    ["Cereals & Grains", "Cereals", "photo-1621956838481-f8f616950454"],
    ["Legumes", "Legumes", "photo-1542990253-a781e04c0082"],
    ["Cosmetics", "Cosmetics", "photo-1522335789203-aabd1fc54bc9"],
    ["Cooking Essentials", "Cooking Essentials", "photo-1757801752791-8bcd63cec878"],
    ["Canned Foods", "Canned Foods", "photo-1626607007733-d09228471d9f"],
    ["Beverages", "Drinks", "photo-1680404005217-a441afdefe83"],
  ];
  for (const [label, categoryName, photo] of categoryTiles) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "category-card";
    button.classList.toggle("is-active", activeCategory === categoryName);
    button.dataset.category = categoryName;
    button.setAttribute("role", "listitem");
    const image = document.createElement("img");
    image.src = `https://images.unsplash.com/${photo}?auto=format&fit=crop&w=480&q=80`;
    image.alt = "";
    image.loading = "lazy";
    const meta = document.createElement("div");
    meta.className = "category-meta";
    const title = document.createElement("strong");
    title.textContent = label;
    meta.append(title);
    button.append(image, meta);
    categoryGrid.append(button);
  }
  const menu = document.getElementById("nav-category-menu");
  if (menu) {
    menu.replaceChildren();
    for (const [label, categoryName] of categoryTiles) {
      const link = document.createElement("a");
      link.href = "#shop";
      link.textContent = label;
      link.dataset.category = categoryName;
      menu.append(link);
    }
  }
}

function renderFilterPills() {
  categoryFilters.replaceChildren();
  const names = ["All", ...CATEGORIES.map((category) => category.name)];

  for (const name of names) {
    const count = name === "All" ? products.length : countProductsInCategory(name);
    const isComingSoon = name !== "All" && count === 0;
    const isActive = !isComingSoon && activeCategory === name;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "filter-pill";
    button.classList.toggle("is-active", isActive);
    button.classList.toggle("is-coming-soon", isComingSoon);
    button.dataset.category = name;
    button.setAttribute("aria-pressed", String(isActive));
    button.textContent = getCategoryLabel(name);

    if (isComingSoon) {
      button.disabled = true;
      button.setAttribute("aria-disabled", "true");
      button.title = `${getCategoryLabel(name)} products coming soon`;
    }

    categoryFilters.append(button);
  }
}

// ---------- Rendering products ----------
function getFilteredProducts() {
  const query = searchQuery.trim().toLowerCase();

  return products.filter((product) => {
    const matchesCategory = categoryMatches(product, activeCategory);
    if (!matchesCategory) {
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

function createImagePlaceholder(product) {
  const placeholder = document.createElement("div");
  placeholder.className = "card-placeholder";

  const icon = document.createElement("div");
  icon.className = "card-icon";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = product.icon || "🛒";

  const label = document.createElement("span");
  label.className = "card-placeholder-label";
  label.textContent = "Photo coming soon";

  placeholder.append(icon, label);
  return placeholder;
}

function createProductCard(product) {
  const article = document.createElement("article");
  article.className = "card";

  // Media section (ready for real uploaded product photos; clean fallback otherwise)
  const media = document.createElement("div");
  media.className = "card-media";

  const badge = document.createElement("span");
  badge.className = `stock-badge ${product.available ? "in-stock" : "out-of-stock"}`;
  badge.textContent = product.available ? "In Stock" : "Out of Stock";

  const safeUrl = getSafeImageUrl(product.image_url);
  if (safeUrl) {
    const img = document.createElement("img");
    img.src = safeUrl;
    img.alt = product.name;
    img.loading = "lazy";
    img.decoding = "async";
    img.addEventListener("error", () => {
      media.classList.remove("has-photo");
      media.replaceChildren(createImagePlaceholder(product), badge);
    });
    media.classList.add("has-photo");
    media.append(img);
  } else {
    media.append(createImagePlaceholder(product));
  }

  media.append(badge);

  // Body section
  const body = document.createElement("div");
  body.className = "card-body";

  const category = document.createElement("span");
  category.className = "card-category";
  category.textContent = getCategoryLabel(product.category);

  const title = document.createElement("h3");
  title.textContent = product.name;

  body.append(category, title);

  if (product.package_size) {
    const size = document.createElement("p");
    size.className = "card-size";
    size.textContent = product.package_size;
    body.append(size);
  }

  const desc = document.createElement("p");
  desc.className = "card-desc";
  desc.textContent = product.description;

  const footer = document.createElement("div");
  footer.className = "card-footer";

  const price = document.createElement("p");
  price.className = "price";
  price.textContent = formatKsh(product.price);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "add-btn";
  button.dataset.productId = product.id;
  button.disabled = !product.available;
  button.textContent = product.available ? (product.optionGroups?.length ? "Choose options" : "Add to Cart") : "Out of Stock";

  footer.append(price, button);
  body.append(desc, footer);
  article.append(media, body);
  return article;
}

function renderProducts() {
  const filtered = getFilteredProducts();
  productGrid.replaceChildren();

  for (const product of filtered) {
    productGrid.append(createProductCard(product));
  }

  const hasResults = filtered.length > 0;
  productGrid.hidden = !hasResults;
  noResults.hidden = hasResults;

  const label = activeCategory === "All" ? "all categories" : getCategoryLabel(activeCategory);
  resultsCount.textContent = `Showing ${filtered.length} ${filtered.length === 1 ? "product" : "products"} in ${label}`;
}

function renderFeaturedProducts() {
  const grid = document.getElementById("featured-grid");
  if (!grid) return;
  const lanes = [
    { direction: "left", speed: 46, offset: 0 },
    { direction: "right", speed: 57, offset: 2 },
    { direction: "left", speed: 68, offset: 4 },
  ];
  const rows = lanes.map((lane, laneIndex) => {
    const row = document.createElement("div");
    row.className = `marquee-row marquee-row-${lane.direction}`;
    row.style.setProperty("--marquee-duration", `${lane.speed}s`);
    row.style.setProperty("--row-offset", `${laneIndex * 23}px`);
    const track = document.createElement("div");
    track.className = "marquee-track";
    const ordered = products.map((_, index) => products[(index + lane.offset) % products.length]);
    const firstSet = document.createElement("div");
    firstSet.className = "marquee-set";
    ordered.forEach((product) => firstSet.append(createProductCard(product)));
    const secondSet = firstSet.cloneNode(true);
    secondSet.setAttribute("aria-hidden", "true");
    secondSet.querySelectorAll("button").forEach((button) => { button.tabIndex = -1; });
    track.append(firstSet, secondSet);
    row.append(track);
    return row;
  });
  grid.replaceChildren(...rows);
}

function startHeroSlider() {
  const panel = document.querySelector(".hero-panel");
  const dots = [...document.querySelectorAll(".hero-dots button")];
  if (!panel || dots.length < 2) return;
  const photos = [
    "photo-1608198093002-ad4e005484df",
    "photo-1550583724-b2692b85b150",
    "photo-1542838132-92c53300491e",
  ];
  let active = 0;
  let timer;
  const show = (index) => {
    active = index;
    panel.style.backgroundImage = `linear-gradient(0deg,#163b27aa,transparent 70%),url('https://images.unsplash.com/${photos[active]}?auto=format&fit=crop&w=900&q=85')`;
    dots.forEach((dot, dotIndex) => dot.classList.toggle("is-active", dotIndex === active));
  };
  const play = () => { clearInterval(timer); timer = setInterval(() => show((active + 1) % photos.length), 5000); };
  dots.forEach((dot, index) => dot.addEventListener("click", () => { show(index); play(); }));
  panel.addEventListener("mouseenter", () => clearInterval(timer));
  panel.addEventListener("mouseleave", play);
  show(0);
  play();
}

function selectCategory(categoryName, shouldScroll) {
  if (categoryName !== "All" && countProductsInCategory(categoryName) === 0) {
    return;
  }

  activeCategory = categoryName;
  renderCategories();
  renderFilterPills();
  renderProducts();

  if (shouldScroll) {
    document.getElementById("shop").scrollIntoView({ behavior: "smooth" });
  }
}

// ---------- Rendering cart ----------
function makeQuantityButton(label, action, lineKey, productName) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "qty-btn";
  button.dataset.action = action;
  button.dataset.lineKey = lineKey;
  button.textContent = label === "+" ? "+" : "\u2212";
  button.setAttribute("aria-label", `${action === "plus" ? "Add one" : "Remove one"} ${productName}`);
  return button;
}

function renderCart() {
  orderList.replaceChildren();

  let renderedCount = 0;
  for (const [lineKey, line] of order) {
    const { productId, optionIds, qty } = line;
    const product = getProductById(productId);
    if (!product) {
      continue;
    }

    renderedCount += 1;

    const row = document.createElement("li");
    row.className = "order-item";

    const info = document.createElement("div");
    info.className = "order-item-info";

    const name = document.createElement("strong");
    const labels = getOptionLabels(product, optionIds);
    name.textContent = `${product.name}${labels.length ? ` — ${labels.join(", ")}` : ""}`;

    const unit = document.createElement("span");
    unit.className = "order-item-unit";
    unit.textContent = `${formatKsh(getOptionPrice(product, optionIds))} each`;

    info.append(name, unit);

    const controls = document.createElement("div");
    controls.className = "order-item-controls";

    const linePrice = document.createElement("span");
    linePrice.className = "line-price";
    linePrice.textContent = formatKsh(getOptionPrice(product, optionIds) * qty);

    const qtyBox = document.createElement("div");
    qtyBox.className = "qty-controls";

    const qtyValue = document.createElement("span");
    qtyValue.className = "qty-value";
    qtyValue.textContent = String(qty);

    qtyBox.append(
      makeQuantityButton("-", "minus", lineKey, product.name),
      qtyValue,
      makeQuantityButton("+", "plus", lineKey, product.name),
    );

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "remove-btn";
    removeBtn.dataset.action = "remove";
    removeBtn.dataset.lineKey = lineKey;
    removeBtn.setAttribute("aria-label", `Remove ${name.textContent} from cart`);
    removeBtn.textContent = "Remove";

    controls.append(qtyBox, linePrice, removeBtn);
    row.append(info, controls);
    orderList.append(row);
  }

  const { totalItems, subtotal, deliveryFee, total } = getCartMetrics();
  const isEmpty = renderedCount === 0;

  emptyMessage.hidden = !isEmpty;
  orderList.hidden = isEmpty;
  cartSummary.hidden = isEmpty;
  clearButton.disabled = isEmpty;
  if (placeOrderBtn) {
    placeOrderBtn.disabled = isEmpty;
  }

  orderItemCount.textContent = String(totalItems);
  orderSubtotal.textContent = formatKsh(subtotal);
  orderTotal.textContent = formatKsh(total);

  // Update delivery row message when online checkout address is filled
  const deliveryRowValue = cartSummary.querySelector(".summary-note span:last-child");
  if (deliveryRowValue) {
    deliveryRowValue.textContent = deliveryFee > 0 ? formatKsh(deliveryFee) : "KSh 0 (Pickup)";
  }

  for (const badge of cartBadges) {
    badge.textContent = String(totalItems);
  }

  if (isEmpty) {
    whatsappLink.href = "#cart";
    whatsappLink.classList.add("disabled");
    whatsappLink.setAttribute("aria-disabled", "true");
  } else {
    whatsappLink.href = `https://wa.me/${PHONE}?text=${encodeURIComponent(buildMessage())}`;
    whatsappLink.classList.remove("disabled");
    whatsappLink.removeAttribute("aria-disabled");
  }
}

// ---------- Open or closed badge ----------
function updateOpenStatus() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    weekday: "short",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const day = parts.find((part) => part.type === "weekday").value;
  const hour = Number(parts.find((part) => part.type === "hour").value);

  const isOpen = day !== CLOSED_DAY && hour >= OPEN_HOUR && hour < CLOSE_HOUR;
  statusBadge.textContent = isOpen ? "We are open now" : "We are closed right now";
  statusBadge.classList.toggle("open", isOpen);
  statusBadge.classList.toggle("closed", !isOpen);
}

// ---------- Events ----------
categoryGrid.addEventListener("click", (event) => {
  const card = event.target.closest("button[data-category]");
  if (!card || card.disabled) {
    return;
  }
  selectCategory(card.dataset.category, true);
});

document.getElementById("nav-category-menu")?.addEventListener("click", (event) => {
  const link = event.target.closest("a[data-category]");
  if (!link) return;
  selectCategory(link.dataset.category, true);
});

document.getElementById("featured-grid")?.addEventListener("click", (event) => {
  const button = event.target.closest("button.add-btn[data-product-id]");
  if (button && !button.disabled) handleAddButton(button.dataset.productId);
});

categoryFilters.addEventListener("click", (event) => {
  const pill = event.target.closest("button[data-category]");
  if (!pill || pill.disabled) {
    return;
  }
  selectCategory(pill.dataset.category, false);
});

productGrid.addEventListener("click", (event) => {
  const button = event.target.closest("button.add-btn[data-product-id]");
  if (!button || button.disabled) {
    return;
  }
  handleAddButton(button.dataset.productId);
  button.textContent = "Added \u2713";
  button.classList.add("is-added");
  setTimeout(() => {
    const product = getProductById(button.dataset.productId);
    button.textContent = product?.optionGroups?.length ? "Choose options" : "Add to Cart";
    button.classList.remove("is-added");
  }, 850);
});

searchInput.addEventListener("input", () => {
  searchQuery = searchInput.value;
  clearSearchBtn.hidden = searchQuery.length === 0;
  renderProducts();
});

document.querySelectorAll("[data-search-mirror]").forEach((input) => {
  input.addEventListener("input", () => {
    searchInput.value = input.value;
    searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    if (input !== searchInput) document.getElementById("shop").scrollIntoView({ behavior: "smooth" });
  });
});

clearSearchBtn.addEventListener("click", () => {
  searchQuery = "";
  searchInput.value = "";
  clearSearchBtn.hidden = true;
  searchInput.focus();
  renderProducts();
});

resetFiltersBtn.addEventListener("click", () => {
  searchQuery = "";
  searchInput.value = "";
  clearSearchBtn.hidden = true;
  selectCategory("All", false);
});

orderList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action][data-line-key]");
  if (!button) {
    return;
  }
  const { action, lineKey } = button.dataset;
  if (action === "plus") {
    changeQuantity(lineKey, 1);
  } else if (action === "minus") {
    changeQuantity(lineKey, -1);
  } else if (action === "remove") {
    removeItem(lineKey);
  }
});

clearButton.addEventListener("click", clearOrder);

if (navToggle && navMenu) {
  navToggle.addEventListener("click", () => {
    const isOpen = navMenu.classList.toggle("is-open");
    navToggle.setAttribute("aria-expanded", String(isOpen));
  });

  navMenu.addEventListener("click", (event) => {
    if (event.target.closest("a")) {
      navMenu.classList.remove("is-open");
      navToggle.setAttribute("aria-expanded", "false");
    }
  });
}

// ---------- Supabase integration (live products, announcements, orders) ----------
async function loadAnnouncementFromSupabase() {
  if (!supabaseClient || !announcementBanner || !announcementText) {
    return;
  }
  try {
    const { data, error } = await supabaseClient
      .from("announcements")
      .select("message")
      .eq("active", true)
      .order("updated_at", { ascending: false })
      .limit(1);

    if (error || !data || data.length === 0) {
      announcementBanner.hidden = true;
      return;
    }

    announcementText.textContent = data[0].message;
    const offerMessage = document.getElementById("offer-message");
    if (offerMessage) offerMessage.textContent = data[0].message;
    announcementBanner.hidden = false;
  } catch (error) {
    // Keep banner hidden if Supabase is unreachable
  }
}

async function loadProductsFromSupabase() {
  if (!supabaseClient) {
    return;
  }
  try {
    let response = await supabaseClient
      .from("products")
      .select(
        "id, name, description, price, category, image_url, image_path, package_size, available, stock_quantity, icon"
      )
      .order("created_at", { ascending: true });

    // Graceful retry if package_size migration hasn't been run yet
    if (
      response.error &&
      String(response.error.message || "").toLowerCase().includes("package_size")
    ) {
      response = await supabaseClient
        .from("products")
        .select(
          "id, name, description, price, category, image_url, image_path, available, stock_quantity, icon"
        )
        .order("created_at", { ascending: true });
    }

    if (response.error) {
      console.error("Failed to load products from Supabase:", response.error.message);
      return;
    }

    if (!Array.isArray(response.data)) {
      return;
    }

    const oldProducts = products;
    products = response.data.map((row) => ({
      ...row,
      price: Number(row.price),
      package_size: row.package_size || "",
      optionGroups: [],
    }));

    const productIds = products.map((product) => product.id);
    if (productIds.length) {
      const { data: groups, error: groupsError } = await supabaseClient
        .from("product_option_groups")
        .select("id, product_id, name, required, sort_order, product_options(id, name, extra_price, is_default, sort_order, active)")
        .in("product_id", productIds)
        .order("sort_order", { ascending: true });
      if (groupsError) console.error("Failed to load product options:", groupsError.message);
      else for (const group of groups || []) {
        const product = products.find((item) => item.id === group.product_id);
        if (!product) continue;
        product.optionGroups.push({
          ...group,
          options: (group.product_options || []).filter((option) => option.active)
            .sort((a, b) => a.sort_order - b.sort_order),
        });
      }
    }

    // Remap any previously saved cart items by name when switching from local IDs to UUIDs
    const remapped = new Map();
    for (const line of order.values()) {
      const previousProduct = oldProducts.find((p) => p.id === line.productId);
      const target = getProductById(line.productId) || (previousProduct && getProductByName(previousProduct.name));
      if (!target) continue;
      const optionIds = line.optionIds.filter((optionId) => target.optionGroups.some((group) => group.options.some((option) => option.id === optionId)));
      const key = cartLineKey(target.id, optionIds);
      const existing = remapped.get(key);
      remapped.set(key, { productId: target.id, optionIds, qty: (existing?.qty || 0) + line.qty });
    }
    order.clear();
    for (const [key, line] of remapped) {
      order.set(key, line);
    }
    saveOrder();

    if (activeCategory !== "All" && countProductsInCategory(activeCategory) === 0) {
      activeCategory = "All";
    }

    renderCategories();
    renderFilterPills();
    renderProducts();
    renderFeaturedProducts();
    renderCart();
  } catch (error) {
    console.error("Network error while loading products:", error);
  }
}

async function handleCheckoutSubmit(event) {
  event.preventDefault();
  clearCheckoutFeedback();

  if (order.size === 0) {
    showCheckoutFeedback("Your cart is empty. Add products before placing an order.", "error");
    return;
  }

  const customerName = customerNameInput.value.trim();
  const customerPhone = customerPhoneInput.value.trim();
  const deliveryAddress = deliveryAddressInput.value.trim();
  const paymentMethod = paymentMethodInput.value;

  if (customerName.length < 2) {
    showCheckoutFeedback("Please enter your full name.", "error");
    return;
  }
  if (customerPhone.length < 7) {
    showCheckoutFeedback("Please enter a valid phone number.", "error");
    return;
  }

  if (!supabaseClient) {
    showCheckoutFeedback(
      "Online order saving is not connected yet. Add your Supabase keys in config.js or tap Send order on WhatsApp above.",
      "error"
    );
    return;
  }

  const items = [];
  for (const line of order.values()) {
    const { productId, optionIds, qty } = line;
    const product = getProductById(productId);
    if (product && product.available) {
      items.push({ product_id: productId, option_ids: optionIds, qty });
    }
  }

  if (items.length === 0) {
    showCheckoutFeedback("No available items in your cart.", "error");
    return;
  }

  placeOrderBtn.disabled = true;
  placeOrderBtn.textContent = "Placing order...";

  try {
    const { data, error } = await supabaseClient.rpc("create_order", {
      p_customer_name: customerName,
      p_customer_phone: customerPhone,
      p_delivery_address: deliveryAddress,
      p_items: items,
      p_payment_method: paymentMethod,
    });

    if (error) {
      showCheckoutFeedback(error.message || "Could not place order. Please try again.", "error");
      return;
    }

    const shortId = data && data.id ? String(data.id).slice(0, 8).toUpperCase() : "NEW";
    const verifiedTotal = data && data.total !== undefined ? formatKsh(data.total) : "";
    const paymentNote =
      paymentMethod === "M-Pesa"
        ? " Payment status: pending (M-Pesa confirmation will be arranged with the shop)."
        : " Payment: Pay on Delivery.";

    order.clear();
    saveOrder();
    checkoutForm.reset();
    renderCart();

    showCheckoutFeedback(
      `Order #${shortId} received! Verified total: ${verifiedTotal}.${paymentNote}`,
      "success"
    );
    showToast("Order saved successfully");
  } catch (err) {
    showCheckoutFeedback("Network error. Please try again or order via WhatsApp.", "error");
  } finally {
    placeOrderBtn.disabled = order.size === 0;
    placeOrderBtn.textContent = "Confirm & Place Order";
  }
}

if (deliveryAddressInput) {
  deliveryAddressInput.addEventListener("input", renderCart);
}

if (checkoutForm) {
  checkoutForm.addEventListener("submit", handleCheckoutSubmit);
}

// ---------- Start ----------
contactLink.href = `https://wa.me/${PHONE}`;
const configuredPhone = window.MTAANI_CONFIG?.whatsappNumber || PHONE;
document.getElementById("top-whatsapp")?.setAttribute("href", `https://wa.me/${configuredPhone}`);
renderCategories();
renderFilterPills();
renderProducts();
renderFeaturedProducts();
renderCart();
startHeroSlider();
updateOpenStatus();
setInterval(updateOpenStatus, 60000);
loadAnnouncementFromSupabase();
loadProductsFromSupabase();
