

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
  hours: string;
}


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
      "Log in, choose Make a Reservation, pick your date, time and party size, and choose a table. Enter the code we email you to confirm. You will see your booking under My Reservations.",
  },
  {
    id: "duration",
    question: "How long is a table reservation?",
    answer:
      "Each reservation is for 2 hours. Your booking must finish before we close, so please choose your start time with that in mind.",
  },
  {
    id: "party-size",
    question: "What is the largest group you can seat?",
    answer:
      "Our standard reservable tables seat up to 8 guests. For larger groups, please contact us directly so our team can arrange seating.",
  },
  {
    id: "cancel",
    question: "Can I change or cancel my reservation?",
    answer:
      "Yes. Open My Reservations to change or cancel your booking any time before it starts.",
  },
  {
    id: "late-arrival",
    question: "What if I am running late?",
    answer:
      "If you are running late, please let us know. Tables are flagged after 10 minutes past the booking time and may be released after 20 minutes.",
  },
  {
    id: "dietary",
    question: "Do you cater to dietary needs?",
    answer:
      "Yes. Dietary tags are shown on dishes in our menu. Please let our staff know about any allergies when you visit.",
  },
];

export const OFFERS: Offer[] = [];

export const REVIEWS: Review[] = [];
