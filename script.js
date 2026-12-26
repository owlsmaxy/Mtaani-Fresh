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
  { name: "Drinks", label: "Beverages", icon: "🧃", description: "Tea, juice and soft drinks" },
  { name: "Groceries", icon: "🛒", description: "Pantry staples" },
  { name: "Fresh Produce", icon: "🥬", description: "Farm-fresh picks" },
  { name: "Cereals & Grains", icon: "🌾", description: "Rice, flour and porridge" },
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

// Cart stores Map<stable cart key, { productId, optionIds, qty }>.
const order = loadOrder();
const optionModal = document.getElementById("option-modal");
const optionModalContent = document.getElementById("option-modal-content");
const closeOptionModalButton = document.getElementById("close-option-modal");
let activeOptionProduct = null;
let activeOptionChoices = new Map();
let activeOptionQuantity = 1;
let modalReturnFocus = null;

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

function getCartKey(productId, optionIds = []) {
  return `${productId}::${[...optionIds].sort().join(",")}`;
}

function getProductGroups(product) {
  return Array.isArray(product?.option_groups) ? product.option_groups : [];
}

function getOption(product, optionId) {
  for (const group of getProductGroups(product)) {
    const option = (group.options || []).find((item) => item.id === optionId);
    if (option) return { group, option };
  }
  return null;
}

function getSelectedOptionIds(choices = activeOptionChoices) {
  return [...choices.values()].filter(Boolean);
}

function getLineUnitPrice(product, optionIds = []) {
  return Number(product.price) + optionIds.reduce((sum, optionId) => {
    const match = getOption(product, optionId);
    return sum + (match ? Number(match.option.extra_price || 0) : 0);
  }, 0);
}

function getLineOptionsText(product, optionIds = [], includeGroupNames = false) {
  return optionIds.map((optionId) => {
    const match = getOption(product, optionId);
    if (!match) return "";
    return includeGroupNames ? `${match.group.name}: ${match.option.name}` : match.option.name;
  }).filter(Boolean).join(", ");
}

function getCombinationMax(product, optionIds = []) {
  if (!getProductGroups(product).length) return Number.POSITIVE_INFINITY;
  const tracked = optionIds.map((id) => getOption(product, id)?.option)
    .filter((option) => option && option.stock_qty !== null && option.stock_qty !== undefined);
  return tracked.length ? Math.min(99, ...tracked.map((option) => Number(option.stock_qty))) : 99;
}

function getMinimumProductPrice(product) {
  return Number(product.price) + getProductGroups(product).reduce((sum, group) => {
    if (!group.required) return sum;
    const available = (group.options || []).filter((option) => option.active && option.stock_qty !== 0);
    return sum + (available.length ? Math.min(...available.map((option) => Number(option.extra_price || 0))) : 0);
  }, 0);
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

    if (raw.version === 2 && Array.isArray(raw.items)) {
      for (const item of raw.items) {
        if (
          item && typeof item.product_id === "string" &&
          Array.isArray(item.option_ids) &&
          item.option_ids.every((id) => typeof id === "string") &&
          Number.isInteger(item.qty) && item.qty > 0
        ) {
          saved.set(getCartKey(item.product_id, item.option_ids), {
            productId: item.product_id,
            optionIds: item.option_ids,
            qty: item.qty,
          });
        }
      }
      return saved;
    }

    for (const [key, value] of Object.entries(raw)) {
      // New format: { "<productId>": quantity }
      if (typeof value === "number" && Number.isInteger(value) && value > 0) {
        const product = getProductById(key) || getProductByName(key);
        if (product) {
          saved.set(getCartKey(product.id), { productId: product.id, optionIds: [], qty: value });
        }
        continue;
      }

      // Legacy format: { "<productName>": { price, qty } }
      if (value && typeof value === "object" && Number.isInteger(value.qty) && value.qty > 0) {
        const matched = getProductById(key) || getProductByName(key);
        if (matched) {
          const cartKey = getCartKey(matched.id);
          const previous = saved.get(cartKey);
          saved.set(cartKey, {
            productId: matched.id,
            optionIds: [],
            qty: (previous?.qty || 0) + value.qty,
          });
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
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: 2,
      items: [...order.values()],
    }));
  } catch (error) {
    // Storage blocked: the cart still works for this session.
  }
}

function getCartMetrics() {
  let totalItems = 0;
  let subtotal = 0;

  for (const line of order.values()) {
    const product = getProductById(line.productId);
    if (!product || !product.available) {
      continue;
    }
    totalItems += line.qty;
    subtotal += getLineUnitPrice(product, line.optionIds) * line.qty;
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
    const product = getProductById(line.productId);
    if (!product || !product.available) {
      continue;
    }
    const optionText = getLineOptionsText(product, line.optionIds);
    const unitPrice = getLineUnitPrice(product, line.optionIds);
    const displayName = optionText ? `${product.name} (${optionText})` : product.name;
    lines.push(`- ${displayName} x${line.qty} = ${formatKsh(unitPrice * line.qty)}`);
  }
  lines.push(`Subtotal: ${formatKsh(subtotal)}`);
  lines.push("Delivery fee to be confirmed.");
  return lines.join("\n");
}

// ---------- Changing the cart ----------
function addItem(productId, optionIds = [], quantity = 1) {
  const product = getProductById(productId);
  if (!product || !product.available) {
    return;
  }
  const cartKey = getCartKey(productId, optionIds);
  const existing = order.get(cartKey);
  const maxQty = getCombinationMax(product, optionIds);
  const nextQty = Math.min(maxQty, (existing?.qty || 0) + quantity);
  if (nextQty < 1) return;
  order.set(cartKey, { productId, optionIds: [...optionIds], qty: nextQty });
  saveOrder();
  renderCart();
  showToast(`${product.name} added to cart`);
}

function changeQuantity(cartKey, change) {
  const line = order.get(cartKey);
  if (!line) {
    return;
  }
  const product = getProductById(line.productId);
  const next = Math.min(getCombinationMax(product, line.optionIds), line.qty + change);
  if (next <= 0) {
    order.delete(cartKey);
  } else {
    order.set(cartKey, { ...line, qty: next });
  }
  saveOrder();
  renderCart();
}

function removeItem(cartKey) {
  const line = order.get(cartKey);
  const product = line ? getProductById(line.productId) : null;
  order.delete(cartKey);
  saveOrder();
  renderCart();
  if (product) {
    showToast(`${product.name} removed from cart`);
  }
}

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
// The database keeps the name "Drinks"; shoppers see "Beverages".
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
    ["Cereals & Grains", "Cereals & Grains", "photo-1621956838481-f8f616950454"],
    ["Legumes", "Legumes", "photo-1542990253-a781e04c0082"],
    ["Cosmetics", "Cosmetics", "photo-1522335789203-aabd1fc54bc9"],
    ["Cooking Essentials", "Cooking Essentials", "photo-1757801752791-8bcd63cec878"],
    ["Canned Foods", "Canned Foods", "photo-1626607007733-d09228471d9f"],
    ["Beverages", "Drinks", "photo-1680404005217-a441afdefe83"],
    ["More Items", "All", "photo-1542838132-92c53300491e"],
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
    if (categoryName !== "All" && countProductsInCategory(categoryName) === 0) {
      const note = document.createElement("span");
      note.textContent = "Coming soon";
      meta.append(note);
    }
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
  const groups = getProductGroups(product);
  const hasPriceVariation = groups.some((group) => {
    const extras = (group.options || []).filter((option) => option.active && option.stock_qty !== 0)
      .map((option) => Number(option.extra_price || 0));
    return extras.length > 0 && (new Set(extras).size > 1 || (!group.required && extras.some((extra) => extra > 0)));
  });
  const lowestPrice = groups.length ? getMinimumProductPrice(product) : Number(product.price);
  price.textContent = groups.length && hasPriceVariation
    ? `From ${formatKsh(lowestPrice)}`
    : formatKsh(lowestPrice);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "add-btn";
  button.dataset.productId = product.id;
  button.disabled = !product.available;
  button.textContent = !product.available
    ? "Out of Stock"
    : groups.length
      ? "Choose options"
      : "▣  Add to Cart";

  footer.append(price, button);
  body.append(desc, footer);
  article.append(media, body);
  return article;
}

function createOptionModalImage(product) {
  const safeUrl = getSafeImageUrl(product.image_url);
  if (!safeUrl) return createImagePlaceholder(product);
  const image = document.createElement("img");
  image.src = safeUrl;
  image.alt = product.name;
  image.loading = "eager";
  image.addEventListener("error", () => image.replaceWith(createImagePlaceholder(product)));
  return image;
}

function getModalQuantityLimit() {
  if (!activeOptionProduct) return 99;
  const optionIds = getSelectedOptionIds();
  const cartKey = getCartKey(activeOptionProduct.id, optionIds);
  const existingQty = order.get(cartKey)?.qty || 0;
  return Math.max(0, getCombinationMax(activeOptionProduct, optionIds) - existingQty);
}

function updateOptionModalPrice() {
  if (!activeOptionProduct) return;
  const optionIds = getSelectedOptionIds();
  const unitPrice = getLineUnitPrice(activeOptionProduct, optionIds);
  const maxQty = getModalQuantityLimit();
  const hasRequiredChoices = getProductGroups(activeOptionProduct).every((group) => {
    if (!group.required) return true;
    const option = getOption(activeOptionProduct, activeOptionChoices.get(group.id))?.option;
    return Boolean(option && option.active && option.stock_qty !== 0);
  });
  activeOptionQuantity = Math.min(Math.max(1, activeOptionQuantity), Math.max(1, maxQty));
  const unitPriceNode = optionModalContent.querySelector("[data-modal-unit-price]");
  const quantityNode = optionModalContent.querySelector("[data-modal-quantity]");
  const addButton = optionModalContent.querySelector("[data-modal-add]");
  if (unitPriceNode) unitPriceNode.textContent = formatKsh(unitPrice);
  if (quantityNode) quantityNode.textContent = String(activeOptionQuantity);
  if (addButton) {
    addButton.disabled = maxQty < 1 || !hasRequiredChoices;
    addButton.textContent = maxQty < 1
      ? "Unavailable"
      : !hasRequiredChoices
        ? "Choose required options"
        : `Add to cart — ${formatKsh(unitPrice * activeOptionQuantity)}`;
  }
  const minusButton = optionModalContent.querySelector("[data-modal-minus]");
  const plusButton = optionModalContent.querySelector("[data-modal-plus]");
  if (minusButton) minusButton.disabled = activeOptionQuantity <= 1;
  if (plusButton) plusButton.disabled = maxQty < 1 || activeOptionQuantity >= maxQty;
}

function makeOptionChoiceButton(group, option) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "option-choice";
  button.setAttribute("role", "radio");
  button.dataset.groupId = group.id;
  button.dataset.optionId = option.id;
  button.disabled = !option.active || option.stock_qty === 0;
  button.setAttribute("aria-checked", String(activeOptionChoices.get(group.id) === option.id));
  const name = document.createElement("span");
  name.textContent = option.name;
  button.append(name);
  if (Number(option.extra_price) > 0) {
    const extra = document.createElement("small");
    extra.textContent = `+${formatKsh(option.extra_price)}`;
    button.append(extra);
  }
  if (button.disabled) {
    const unavailable = document.createElement("small");
    unavailable.textContent = "Unavailable";
    button.append(unavailable);
  }
  return button;
}

function renderOptionModal() {
  optionModalContent.replaceChildren();
  const image = createOptionModalImage(activeOptionProduct);
  image.classList.add("option-modal-image");

  const heading = document.createElement("h2");
  heading.id = "option-modal-title";
  heading.textContent = activeOptionProduct.name;
  const description = document.createElement("p");
  description.className = "option-modal-description";
  description.textContent = activeOptionProduct.description || "Choose the options you would like.";

  const groupsContainer = document.createElement("div");
  groupsContainer.className = "option-groups";
  for (const group of getProductGroups(activeOptionProduct)) {
    const fieldset = document.createElement("fieldset");
    fieldset.className = "option-group";
    const legend = document.createElement("legend");
    legend.textContent = group.required ? `${group.name} *` : `${group.name} (optional)`;
    fieldset.append(legend);
    const activeOptions = (group.options || []).filter((option) => option.active);
    if (activeOptions.length > 6) {
      const select = document.createElement("select");
      select.className = "option-select";
      select.setAttribute("aria-label", group.name);
      if (!group.required) {
        const skip = document.createElement("option");
        skip.value = "";
        skip.textContent = "No preference";
        select.append(skip);
      }
      for (const option of activeOptions) {
        const choice = document.createElement("option");
        choice.value = option.id;
        choice.disabled = option.stock_qty === 0;
        choice.textContent = option.stock_qty === 0
          ? `${option.name} — Unavailable`
          : `${option.name}${Number(option.extra_price) > 0 ? ` (+${formatKsh(option.extra_price)})` : ""}`;
        choice.selected = activeOptionChoices.get(group.id) === option.id;
        select.append(choice);
      }
      select.addEventListener("change", () => {
        activeOptionChoices.set(group.id, select.value || null);
        updateOptionModalPrice();
      });
      fieldset.append(select);
    } else {
      const list = document.createElement("div");
      list.className = "option-choice-list";
      list.setAttribute("role", "radiogroup");
      list.setAttribute("aria-label", group.name);
      if (!group.required) {
        const skip = document.createElement("button");
        skip.type = "button";
        skip.className = "option-choice option-skip";
        skip.dataset.groupId = group.id;
        skip.dataset.optionId = "";
        skip.setAttribute("role", "radio");
        skip.setAttribute("aria-checked", String(!activeOptionChoices.get(group.id)));
        skip.textContent = "No preference";
        list.append(skip);
      }
      for (const option of activeOptions) list.append(makeOptionChoiceButton(group, option));
      fieldset.append(list);
    }
    groupsContainer.append(fieldset);
  }

  const priceRow = document.createElement("div");
  priceRow.className = "option-modal-price-row";
  const priceLabel = document.createElement("span");
  priceLabel.textContent = "Unit price";
  const unitPrice = document.createElement("strong");
  unitPrice.dataset.modalUnitPrice = "";
  priceRow.append(priceLabel, unitPrice);
  const quantityLabel = document.createElement("span");
  quantityLabel.className = "option-quantity-label";
  quantityLabel.textContent = "Quantity";
  const stepper = document.createElement("div");
  stepper.className = "option-quantity-stepper";
  const minus = document.createElement("button");
  minus.type = "button";
  minus.dataset.modalMinus = "";
  minus.setAttribute("aria-label", "Decrease quantity");
  minus.textContent = "−";
  const quantity = document.createElement("span");
  quantity.dataset.modalQuantity = "";
  const plus = document.createElement("button");
  plus.type = "button";
  plus.dataset.modalPlus = "";
  plus.setAttribute("aria-label", "Increase quantity");
  plus.textContent = "+";
  stepper.append(minus, quantity, plus);
  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "button button-primary option-modal-add";
  addButton.dataset.modalAdd = "";

  optionModalContent.append(image, heading, description, groupsContainer, priceRow, quantityLabel, stepper, addButton);
  updateOptionModalPrice();
}

function openOptionModal(product, trigger) {
  activeOptionProduct = product;
  activeOptionChoices = new Map();
  activeOptionQuantity = 1;
  modalReturnFocus = trigger;
  for (const group of getProductGroups(product)) {
    const defaultOption = (group.options || []).find((option) => option.is_default && option.active && option.stock_qty !== 0);
    activeOptionChoices.set(group.id, defaultOption?.id || null);
  }
  renderOptionModal();
  optionModal.hidden = false;
  document.body.classList.add("has-option-modal");
  document.querySelector("main")?.setAttribute("inert", "");
  document.querySelector(".site-footer")?.setAttribute("inert", "");
  closeOptionModalButton.focus();
}

function closeOptionModal() {
  if (!optionModal || optionModal.hidden) return;
  optionModal.hidden = true;
  document.body.classList.remove("has-option-modal");
  document.querySelector("main")?.removeAttribute("inert");
  document.querySelector(".site-footer")?.removeAttribute("inert");
  activeOptionProduct = null;
  if (modalReturnFocus?.isConnected) modalReturnFocus.focus();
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
  grid.replaceChildren(...products.slice(0, 5).map(createProductCard));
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
function makeQuantityButton(label, action, cartKey, productName) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "qty-btn";
  button.dataset.action = action;
  button.dataset.cartKey = cartKey;
  button.textContent = label === "+" ? "+" : "\u2212";
  button.setAttribute("aria-label", `${action === "plus" ? "Add one" : "Remove one"} ${productName}`);
  return button;
}

function renderCart() {
  orderList.replaceChildren();

  let renderedCount = 0;
  for (const [cartKey, line] of order) {
    const product = getProductById(line.productId);
    if (!product) {
      continue;
    }

    renderedCount += 1;

    const row = document.createElement("li");
    row.className = "order-item";

    const info = document.createElement("div");
    info.className = "order-item-info";

    const name = document.createElement("strong");
    name.textContent = product.name;

    const optionText = getLineOptionsText(product, line.optionIds, true);
    if (optionText) {
      const options = document.createElement("span");
      options.className = "order-item-options";
      options.textContent = optionText;
      info.append(name, options);
    } else {
      info.append(name);
    }

    const unit = document.createElement("span");
    unit.className = "order-item-unit";
    unit.textContent = `${formatKsh(getLineUnitPrice(product, line.optionIds))} each`;

    info.append(unit);

    const controls = document.createElement("div");
    controls.className = "order-item-controls";

    const linePrice = document.createElement("span");
    linePrice.className = "line-price";
    linePrice.textContent = formatKsh(getLineUnitPrice(product, line.optionIds) * line.qty);

    const qtyBox = document.createElement("div");
    qtyBox.className = "qty-controls";

    const qtyValue = document.createElement("span");
    qtyValue.className = "qty-value";
    qtyValue.textContent = String(line.qty);
    const maxQty = getCombinationMax(product, line.optionIds);

    qtyBox.append(
      makeQuantityButton("-", "minus", cartKey, product.name),
      qtyValue,
      makeQuantityButton("+", "plus", cartKey, product.name),
    );
    qtyBox.querySelector('[data-action="plus"]').disabled = line.qty >= maxQty;

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "remove-btn";
    removeBtn.dataset.action = "remove";
    removeBtn.dataset.cartKey = cartKey;
    removeBtn.setAttribute("aria-label", `Remove ${product.name}${optionText ? ` (${optionText})` : ""} from cart`);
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
  if (!button || button.disabled) return;
  const product = getProductById(button.dataset.productId);
  if (getProductGroups(product).length) openOptionModal(product, button);
  else addItem(product.id);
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
  const product = getProductById(button.dataset.productId);
  if (getProductGroups(product).length) {
    openOptionModal(product, button);
    return;
  }
  addItem(product.id);
  button.textContent = "Added \u2713";
  button.classList.add("is-added");
  setTimeout(() => {
    button.textContent = "Add to Cart";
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
  const button = event.target.closest("button[data-action][data-cart-key]");
  if (!button) {
    return;
  }
  const { action, cartKey } = button.dataset;
  if (action === "plus") {
    changeQuantity(cartKey, 1);
  } else if (action === "minus") {
    changeQuantity(cartKey, -1);
  } else if (action === "remove") {
    removeItem(cartKey);
  }
});

closeOptionModalButton?.addEventListener("click", closeOptionModal);
optionModal?.addEventListener("click", (event) => {
  if (event.target === optionModal) {
    closeOptionModal();
    return;
  }
  const choiceButton = event.target.closest(".option-choice[data-group-id]");
  if (choiceButton && !choiceButton.disabled) {
    const { groupId, optionId } = choiceButton.dataset;
    activeOptionChoices.set(groupId, optionId || null);
    optionModalContent.querySelectorAll(".option-choice[data-group-id]").forEach((choice) => {
      if (choice.dataset.groupId === groupId) {
        choice.setAttribute("aria-checked", String(choice === choiceButton));
      }
    });
    updateOptionModalPrice();
    return;
  }
  if (event.target.closest("[data-modal-minus]")) {
    activeOptionQuantity = Math.max(1, activeOptionQuantity - 1);
    updateOptionModalPrice();
  } else if (event.target.closest("[data-modal-plus]")) {
    activeOptionQuantity = Math.min(getModalQuantityLimit(), activeOptionQuantity + 1);
    updateOptionModalPrice();
  } else if (event.target.closest("[data-modal-add]")) {
    addItem(activeOptionProduct.id, getSelectedOptionIds(), activeOptionQuantity);
    closeOptionModal();
  }
});

optionModal?.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeOptionModal();
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = [...optionModal.querySelectorAll(
    'button:not(:disabled), select:not(:disabled), [href], [tabindex]:not([tabindex="-1"])'
  )].filter((element) => !element.hidden);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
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
      option_groups: [],
    }));

    const { data: groupRows, error: groupsError } = await supabaseClient
      .from("product_option_groups")
      .select("id, product_id, name, required, sort_order")
      .in("product_id", products.map((product) => product.id))
      .order("sort_order", { ascending: true });

    if (groupsError) {
      console.warn("Product options are not available yet:", groupsError.message);
    } else if (Array.isArray(groupRows) && groupRows.length) {
      const groupIds = groupRows.map((group) => group.id);
      const { data: optionRows, error: optionsError } = await supabaseClient
        .from("product_options")
        .select("id, group_id, name, extra_price, stock_qty, is_default, active, sort_order")
        .in("group_id", groupIds)
        .order("sort_order", { ascending: true });

      if (optionsError) {
        console.warn("Product option choices could not be loaded:", optionsError.message);
      }
      const productById = new Map(products.map((product) => [product.id, product]));
      const groupById = new Map();
      for (const row of groupRows) {
        const group = { ...row, required: Boolean(row.required), options: [] };
        groupById.set(group.id, group);
        productById.get(group.product_id)?.option_groups.push(group);
      }
      for (const row of optionRows || []) {
        groupById.get(row.group_id)?.options.push({
          ...row,
          extra_price: Number(row.extra_price || 0),
          stock_qty: row.stock_qty === null ? null : Number(row.stock_qty),
          active: Boolean(row.active),
          is_default: Boolean(row.is_default),
        });
      }
    }

    // Remap legacy local product ids by name, and preserve option choices where possible.
    const remapped = new Map();
    for (const line of order.values()) {
      let product = getProductById(line.productId);
      if (!product) {
        const previousProduct = oldProducts.find((item) => item.id === line.productId);
        product = previousProduct ? getProductByName(previousProduct.name) : getProductByName(line.productId);
      }
      if (!product) continue;

      let optionIds = line.optionIds.filter((id) => getOption(product, id));
      const groups = getProductGroups(product);
      if (line.optionIds.length && optionIds.length !== line.optionIds.length) continue;
      if (!line.optionIds.length && groups.length) {
        optionIds = groups.map((group) => (group.options || []).find(
          (option) => option.is_default && option.active && option.stock_qty !== 0
        )?.id).filter(Boolean);
      }
      const hasMissingRequired = groups.some((group) => group.required && !optionIds.some(
        (optionId) => getOption(product, optionId)?.group.id === group.id
      ));
      if (hasMissingRequired) continue;

      const cartKey = getCartKey(product.id, optionIds);
      const existing = remapped.get(cartKey);
      const quantityLimit = getCombinationMax(product, optionIds);
      remapped.set(cartKey, {
        productId: product.id,
        optionIds,
        qty: Math.min(quantityLimit, (existing?.qty || 0) + line.qty),
      });
    }
    order.clear();
    for (const [cartKey, line] of remapped) {
      order.set(cartKey, line);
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
    const product = getProductById(line.productId);
    if (product && product.available) {
      items.push({
        product_id: line.productId,
        option_ids: [...line.optionIds],
        qty: line.qty,
      });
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
