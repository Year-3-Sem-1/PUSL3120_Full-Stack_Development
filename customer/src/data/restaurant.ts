/**
 * Single swap point for landing-page content.
 *
 * The backend does not yet expose public menu, offer, review or contact
 * endpoints. Replace these exports with API-backed data later; the page
 * components only depend on the types below.
 */

export type MenuCategoryId = "starters" | "mains" | "desserts" | "drinks";

export interface MenuItem {
  id: string;
  title: string;
  description: string;
  /** Price in LKR (the restaurant currency). */
  price: number;
  category: MenuCategoryId;
  dietary?: string;
  imageUrl?: string;
}

export interface MenuCategory {
  id: MenuCategoryId;
  label: string;
  imageUrl?: string;
}

export interface Offer {
  id: string;
  title: string;
  description: string;
  imageUrl?: string;
}

export interface Review {
  id: string;
  author: string;
  rating: number;
  text: string;
}

export interface RestaurantInfo {
  name: string;
  tagline: string;
  about: string[];
  address?: string;
  phone?: string;
  email?: string;
  hours?: string;
  social: { label: string; href: string }[];
}

export const RESTAURANT: RestaurantInfo = {
  name: "Restora",
  tagline: "Good Food. Great Moments.",
  about: [
    "Restora is a neighborhood kitchen built around simple, honest cooking. Every plate is prepared fresh to order.",
    "From casual lunches to evening celebrations, we are here for warm hospitality and memorable flavors.",
  ],
  address: "124 Harbor Street, Colombo 03",
  phone: "+94 11 234 5678",
  email: "hello@restora.lk",
  hours: "Daily · 11:00 AM – 10:00 PM",
  social: [],
};

export interface OpeningHour {
  day: string;
  /** Display text, e.g. "11:00 AM – 10:00 PM" or "Closed". */
  hours: string;
}

/** Index matches Date#getDay(): 0 = Sunday. */
export const OPENING_HOURS: OpeningHour[] = [
  { day: "Sunday", hours: "11:00 AM – 9:00 PM" },
  { day: "Monday", hours: "11:00 AM – 10:00 PM" },
  { day: "Tuesday", hours: "11:00 AM – 10:00 PM" },
  { day: "Wednesday", hours: "11:00 AM – 10:00 PM" },
  { day: "Thursday", hours: "11:00 AM – 10:00 PM" },
  { day: "Friday", hours: "11:00 AM – 11:00 PM" },
  { day: "Saturday", hours: "11:00 AM – 11:00 PM" },
];

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const FAQS: FaqItem[] = [
  {
    id: "how-to-book",
    question: "How do I reserve a table?",
    answer:
      "Log in, choose Make a Reservation, pick your date, time and party size, and send your request. You will see it under My Reservations.",
  },
  {
    id: "advance",
    question: "How far ahead can I book?",
    answer: "Tables can be reserved up to 30 days in advance. For weekends and special occasions we recommend booking early.",
  },
  {
    id: "party-size",
    question: "What is the largest group you can seat?",
    answer: "We seat parties of up to 12 guests. For larger groups, please contact us directly.",
  },
  {
    id: "cancel",
    question: "Can I change or cancel my reservation?",
    answer:
      "Yes. Please cancel or change your booking at least 2 hours before your reservation time so we can offer the table to other guests.",
  },
  {
    id: "late-arrival",
    question: "What if I am running late?",
    answer: "We hold your table for 15 minutes after your reservation time. After that it may be released to waiting guests.",
  },
  {
    id: "dietary",
    question: "Do you cater to dietary needs?",
    answer:
      "Yes. Vegetarian, vegan and gluten-free dishes are marked on the menu. Let us know about any allergies when you book.",
  },
];

export const MENU_CATEGORIES: MenuCategory[] = [
  { id: "starters", label: "Starters" },
  { id: "mains", label: "Mains" },
  { id: "desserts", label: "Desserts" },
  { id: "drinks", label: "Drinks" },
];

// Mock menu (kept intentionally until the real menu API is connected).
export const MENU_ITEMS: MenuItem[] = [
  {
    id: "truffle-arancini",
    title: "Truffle Mushroom Arancini",
    description: "Crispy saffron risotto spheres with wild mushrooms, parmesan, and herb aioli.",
    price: 1250,
    category: "starters",
    dietary: "Vegetarian",
  },
  {
    id: "charred-calamari",
    title: "Charred Lemon Calamari",
    description: "Seared squid with blistered cherry tomatoes, capers, and grilled sourdough.",
    price: 1400,
    category: "starters",
  },
  {
    id: "herb-salmon",
    title: "Herb-Crusted Salmon",
    description: "Pan-roasted salmon over crushed baby potatoes, broccolini, and citrus butter.",
    price: 2600,
    category: "mains",
    dietary: "Gluten-Free",
  },
  {
    id: "braised-short-rib",
    title: "Braised Beef Short Rib",
    description: "12-hour braised short rib with parsnip purée, glazed carrots, and red wine jus.",
    price: 3150,
    category: "mains",
  },
  {
    id: "saffron-pasta",
    title: "Saffron Tagliatelle",
    description: "Hand-rolled pasta with roasted zucchini, pine nuts, pesto, and burrata.",
    price: 2100,
    category: "mains",
    dietary: "Vegetarian",
  },
  {
    id: "tiramisu-cup",
    title: "Espresso Tiramisu",
    description: "Savoiardi soaked in house espresso with whipped mascarpone.",
    price: 1050,
    category: "desserts",
    dietary: "Vegetarian",
  },
  {
    id: "burnt-cheesecake",
    title: "Basque Burnt Cheesecake",
    description: "Caramelized vanilla cheesecake served warm with seasonal berries.",
    price: 1100,
    category: "desserts",
    dietary: "Vegetarian",
  },
  {
    id: "yuzu-spritz",
    title: "Sparkling Yuzu Spritz",
    description: "Bright citrus yuzu, crushed mint, and chilled sparkling water.",
    price: 750,
    category: "drinks",
    dietary: "Zero-Proof",
  },
  {
    id: "spiced-cold-brew",
    title: "Cardamom Cold Brew Tonic",
    description: "Single-origin cold brew over botanical tonic with a cardamom finish.",
    price: 650,
    category: "drinks",
    dietary: "Vegan",
  },
];

/** No promotions exist in the system yet — the offers section hides itself when empty. */
export const OFFERS: Offer[] = [];

/** No customer reviews exist in the system yet — the reviews section hides itself when empty. */
export const REVIEWS: Review[] = [];
