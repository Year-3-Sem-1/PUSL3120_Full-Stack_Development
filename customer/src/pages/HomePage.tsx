import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import logoUrl from "../assets/logo.webp";
import heroImage from "../assets/Hero Image.jpg";
import dineInImage from "../assets/dine in image.jpg";
import restaurantImage from "../assets/restaurent image.avif";
import { SiteHeader } from "../components/SiteHeader.tsx";
import { Button, ImagePlaceholder, MenuItemCard, Modal } from "../components/ui/index.ts";
import {
  FAQS,
  MENU_CATEGORIES,
  MENU_ITEMS,
  OFFERS,
  OPENING_HOURS,
  RESTAURANT,
  REVIEWS,
  type MenuCategoryId,
} from "../data/restaurant.ts";
import { useAuth } from "../hooks/useAuth.ts";
import { cn } from "../utils/cn.ts";

const CURRENT_YEAR = new Date().getFullYear();
const TODAY_INDEX = new Date().getDay();
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

function SectionHeading({ eyebrow, title, action }: { eyebrow: string; title: string; action?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        <p className="text-accent text-xs font-extrabold uppercase tracking-[0.2em]">{eyebrow}</p>
        <h2 className="text-heading mt-1.5 text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h2>
      </div>
      {action}
    </div>
  );
}

function StylizedMap({ label }: { label: string }) {
  return (
    <div className="bg-lavender-light border-lavender relative h-full w-full overflow-hidden border-b">
      <svg
        viewBox="0 0 640 300"
        className="h-full w-full object-cover"
        aria-hidden="true"
        preserveAspectRatio="xMidYMid slice"
      >
        <rect width="640" height="300" fill="var(--color-lavender-light)" />
        {/* Harbor coastline */}
        <path d="M0 225 Q190 198 370 242 T640 228 L640 300 L0 300 Z" fill="var(--color-lavender)" />
        {/* City blocks */}
        <rect x="48" y="34" width="96" height="52" rx="10" fill="var(--color-lavender)" opacity="0.65" />
        <rect x="182" y="28" width="128" height="62" rx="10" fill="var(--color-lavender)" opacity="0.55" />
        <rect x="356" y="40" width="110" height="54" rx="10" fill="var(--color-lavender)" opacity="0.65" />
        <rect x="176" y="122" width="142" height="56" rx="10" fill="var(--color-lavender)" opacity="0.5" />
        <rect x="360" y="124" width="102" height="52" rx="10" fill="var(--color-lavender)" opacity="0.6" />
        {/* Arterial roads */}
        <g stroke="var(--color-surface)" strokeWidth="11" fill="none" strokeLinecap="round">
          <path d="M-20 104 L660 112" />
          <path d="M-20 194 L660 186" />
          <path d="M158 -20 L142 320" />
          <path d="M336 -20 L344 320" />
          <path d="M488 -20 L474 320" />
        </g>
        {/* Highlighted approach route */}
        <path
          d="M150 192 L340 189 L338 110"
          stroke="var(--color-primary)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="8 8"
          fill="none"
        />
      </svg>

      {/* Center pin marker with soft pulse */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
        <div className="relative flex items-center justify-center">
          <span className="bg-primary absolute h-14 w-14 animate-ping rounded-full opacity-20" aria-hidden="true" />
          <div className="bg-dark text-inverse shadow-lift relative flex items-center gap-2.5 rounded-full py-2 pr-4 pl-2.5">
            <span className="bg-primary text-inverse flex h-7 w-7 shrink-0 items-center justify-center rounded-full">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} className="h-4 w-4" aria-hidden="true">
                <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
            </span>
            <span className="text-xs font-extrabold tracking-tight">{label}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function HomePage() {
  const { user } = useAuth();

  const [category, setCategory] = useState<MenuCategoryId | "all">("all");
  const [reservationsOpen, setReservationsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const visibleItems = useMemo(
    () => MENU_ITEMS.filter((item) => category === "all" || item.category === category),
    [category],
  );

  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

  const pickCategory = (id: MenuCategoryId | "all") => {
    setCategory(id);
    scrollTo("menu");
  };

  const signInPrompt = (message: string, close: () => void) => (
    <div className="surface-muted rounded-2xl p-4">
      <p className="text-heading text-sm font-extrabold">{message}</p>
      <Link to="/login" onClick={close} className="btn btn-primary btn-sm mt-4">
        Log in
      </Link>
    </div>
  );

  return (
    <div className="bg-app flex min-h-dvh flex-col">
      <SiteHeader
        onOpenReservations={() => setReservationsOpen(true)}
        onOpenOrderHistory={() => setHistoryOpen(true)}
      />

      <main className="flex-1">
        {/* Hero */}
        <section id="home" className="px-4 pt-6 sm:px-6 sm:pt-10 lg:px-8" aria-label="Welcome">
          <div className="shadow-lift relative mx-auto flex min-h-[34rem] w-full max-w-6xl items-end overflow-hidden rounded-[2rem] sm:min-h-[36rem] lg:min-h-[34rem] lg:items-center">
            <img src={heroImage} alt="Signature dishes at Restora" className="absolute inset-0 h-full w-full object-cover" />
            <div className="hero-overlay pointer-events-none absolute inset-0" aria-hidden="true" />

            <div className="animate-fade-up relative z-10 w-full p-6 sm:p-10 lg:max-w-2xl lg:p-14">
              <p className="text-accent text-xs font-extrabold uppercase tracking-[0.2em]">Welcome to {RESTAURANT.name}</p>
              <h1 className="text-inverse mt-3 text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
                Good Food.
                <br />
                Great Moments.
              </h1>
              <p className="text-inverse-75 mt-5 max-w-md text-base leading-7">
                Freshly prepared dishes, made to order and served with care. Join us at the table or save one for later.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button size="lg" onClick={() => scrollTo("reserve")} className="w-full sm:w-auto">
                  Reserve a Table
                </Button>
                <Button size="lg" variant="outline" onClick={() => scrollTo("menu")} className="btn-on-dark-outline w-full sm:w-auto">
                  Explore Menu
                </Button>
              </div>
            </div>
          </div>
        </section>

        {/* Categories */}
        <section className="mx-auto mt-12 w-full max-w-6xl px-4 sm:mt-16 sm:px-6 lg:px-8" aria-label="Categories">
          <SectionHeading eyebrow="Browse" title="Popular Categories" />
          <div className="-mx-4 mt-6 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0">
            {MENU_CATEGORIES.map((item) => {
              const active = category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => pickCategory(active ? "all" : item.id)}
                  aria-pressed={active}
                  className={cn(
                    "surface-card shadow-soft group w-36 shrink-0 overflow-hidden p-2 text-left transition-all duration-200 hover:-translate-y-0.5 sm:w-auto",
                    active && "border-primary ring-primary ring-2",
                  )}
                >
                  <div className="aspect-[4/3] w-full overflow-hidden rounded-2xl">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <ImagePlaceholder label="Photo" />
                    )}
                  </div>
                  <p className="text-heading px-1.5 pt-2.5 pb-1 text-sm font-extrabold">{item.label}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Menu */}
        <section id="menu" className="mx-auto mt-12 w-full max-w-6xl scroll-mt-24 px-4 sm:mt-16 sm:px-6 lg:px-8" aria-label="Menu">
          <SectionHeading
            eyebrow={category === "all" ? "Our Menu" : "Filtered"}
            title={category === "all" ? "Popular Dishes" : (MENU_CATEGORIES.find((c) => c.id === category)?.label ?? "Menu")}
            action={
              category !== "all" ? (
                <button type="button" onClick={() => setCategory("all")} className="btn btn-secondary btn-sm shrink-0">
                  Clear filters
                </button>
              ) : undefined
            }
          />

          {visibleItems.length === 0 ? (
            <div className="surface-muted mt-6 rounded-2xl p-8 text-center">
              <p className="text-heading text-sm font-extrabold">No dishes in this category</p>
              <p className="text-secondary mt-1 text-xs">Clear the filter to see the full menu.</p>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleItems.map((item) => (
                <MenuItemCard
                  key={item.id}
                  title={item.title}
                  description={item.description}
                  price={item.price}
                  dietary={item.dietary}
                  imageUrl={item.imageUrl}
                  category={MENU_CATEGORIES.find((c) => c.id === item.category)?.label ?? ""}
                />
              ))}
            </div>
          )}
        </section>

        {/* Special offers (renders only when offers exist) */}
        {OFFERS.length > 0 ? (
          <section className="mx-auto mt-12 w-full max-w-6xl px-4 sm:mt-16 sm:px-6 lg:px-8" aria-label="Special offers">
            <SectionHeading eyebrow="Deals" title="Special Offers" />
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {OFFERS.map((offer) => (
                <article key={offer.id} className="hero-surface shadow-soft grid overflow-hidden rounded-3xl sm:grid-cols-[1fr_9rem]">
                  <div className="p-6">
                    <h3 className="text-inverse text-lg font-extrabold">{offer.title}</h3>
                    <p className="text-inverse-75 mt-2 text-sm leading-6">{offer.description}</p>
                  </div>
                  <div className="hidden sm:block">
                    {offer.imageUrl ? <img src={offer.imageUrl} alt="" className="h-full w-full object-cover" /> : null}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {/* Reserve */}
        <section id="reserve" className="mx-auto mt-12 w-full max-w-6xl scroll-mt-24 px-4 sm:mt-16 sm:px-6 lg:px-8" aria-label="Reserve your table">
          <div className="surface-lavender grid items-center gap-6 overflow-hidden rounded-3xl p-4 sm:p-6 md:grid-cols-[1fr_1.1fr] md:gap-10 lg:p-8">
            <div className="aspect-[16/10] w-full overflow-hidden rounded-2xl">
              <img src={dineInImage} alt="Dining at Restora" className="h-full w-full object-cover" loading="lazy" />
            </div>
            <div className="px-1 pb-2 md:pb-0">
              <h2 className="text-heading text-xl font-extrabold tracking-tight sm:text-2xl">Reserve Your Table</h2>
              <p className="text-secondary mt-1.5 max-w-lg text-sm leading-6">
                Planning a visit? Save your table in advance so it is ready when you arrive.
              </p>
              <Button size="lg" className="mt-5 w-full sm:w-auto">
                Make a Reservation
              </Button>
            </div>
          </div>
        </section>

        {/* Reviews (renders only when reviews exist) */}
        {REVIEWS.length > 0 ? (
          <section className="mx-auto mt-12 w-full max-w-6xl px-4 sm:mt-16 sm:px-6 lg:px-8" aria-label="Customer reviews">
            <SectionHeading eyebrow="Testimonials" title="What Guests Say" />
            <div className="mt-6 grid gap-5 md:grid-cols-3">
              {REVIEWS.map((review) => (
                <figure key={review.id} className="surface-card shadow-soft p-6">
                  <p className="text-accent text-sm tracking-widest" aria-label={`${review.rating} out of 5`}>
                    {"★".repeat(review.rating)}
                    <span className="text-lavender">{"★".repeat(5 - review.rating)}</span>
                  </p>
                  <blockquote className="text-secondary mt-3 text-sm leading-6">{review.text}</blockquote>
                  <figcaption className="text-heading mt-4 text-sm font-extrabold">{review.author}</figcaption>
                </figure>
              ))}
            </div>
          </section>
        ) : null}

        {/* Visit Us: Opening hours & location */}
        <section id="contact" className="mx-auto mt-12 w-full max-w-6xl scroll-mt-24 px-4 sm:mt-16 sm:px-6 lg:px-8" aria-label="Opening hours and location">
          <SectionHeading eyebrow="Visit Us" title="Hours & Location" />

          <div className="mt-6 grid gap-5 lg:grid-cols-12">
            {/* Dark architectural hours card */}
            <div className="hero-surface shadow-lift flex flex-col justify-between rounded-[2rem] p-6 sm:p-8 lg:col-span-5">
              <div>
                <p className="text-accent text-xs font-extrabold uppercase tracking-[0.2em]">Weekly Schedule</p>
                <h3 className="text-inverse mt-1.5 text-xl font-extrabold tracking-tight">Opening Hours</h3>
                <div className="bg-primary mt-3.5 h-1 w-10 rounded-full" />

                <ul className="mt-6 space-y-1.5">
                  {WEEKDAY_ORDER.map((dayIdx) => {
                    const entry = OPENING_HOURS[dayIdx];
                    if (!entry) return null;
                    const today = dayIdx === TODAY_INDEX;
                    return (
                      <li
                        key={entry.day}
                        className={cn(
                          "flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-sm transition-colors",
                          today ? "bg-inverse-12 border-inverse-15 border font-extrabold" : "text-inverse-75",
                        )}
                      >
                        <span className={cn("flex items-center gap-2", today && "text-inverse")}>
                          {entry.day}
                          {today ? <span className="badge badge-accent">Today</span> : null}
                        </span>
                        <span className={cn("tabular-nums", today ? "text-inverse" : "text-inverse-75")}>
                          {entry.hours}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <p className="text-inverse-60 border-inverse-15 mt-6 border-t pt-4 text-xs">
                Kitchen last order is 30 minutes before closing.
              </p>
            </div>

            {/* Map + interactive contact tiles */}
            <div className="surface-card shadow-lift flex flex-col overflow-hidden rounded-[2rem] lg:col-span-7">
              <div className="min-h-[14rem] w-full flex-1">
                <StylizedMap label={RESTAURANT.address ?? RESTAURANT.name} />
              </div>

              <div className="p-6 sm:p-8">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="surface-muted rounded-2xl p-4">
                    <span className="bg-lavender-light text-heading inline-flex h-8 w-8 items-center justify-center rounded-full">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4" aria-hidden="true">
                        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z" />
                        <circle cx="12" cy="10" r="3" />
                      </svg>
                    </span>
                    <p className="text-secondary mt-3 text-[0.65rem] font-extrabold uppercase tracking-[0.16em]">Address</p>
                    <p className="text-heading mt-1 text-xs font-extrabold leading-5">{RESTAURANT.address}</p>
                  </div>

                  {RESTAURANT.phone ? (
                    <a
                      href={`tel:${RESTAURANT.phone.replace(/\s+/g, "")}`}
                      className="surface-muted hover:bg-lavender-light rounded-2xl p-4 transition-colors"
                    >
                      <span className="bg-lavender-light text-heading inline-flex h-8 w-8 items-center justify-center rounded-full">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4" aria-hidden="true">
                          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92Z" />
                        </svg>
                      </span>
                      <p className="text-secondary mt-3 text-[0.65rem] font-extrabold uppercase tracking-[0.16em]">Call Us</p>
                      <p className="text-heading mt-1 text-xs font-extrabold leading-5">{RESTAURANT.phone}</p>
                    </a>
                  ) : null}

                  {RESTAURANT.email ? (
                    <a
                      href={`mailto:${RESTAURANT.email}`}
                      className="surface-muted hover:bg-lavender-light rounded-2xl p-4 transition-colors"
                    >
                      <span className="bg-lavender-light text-heading inline-flex h-8 w-8 items-center justify-center rounded-full">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4" aria-hidden="true">
                          <rect width="20" height="16" x="2" y="4" rx="2" />
                          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                        </svg>
                      </span>
                      <p className="text-secondary mt-3 text-[0.65rem] font-extrabold uppercase tracking-[0.16em]">Email</p>
                      <p className="text-heading mt-1 truncate text-xs font-extrabold leading-5">{RESTAURANT.email}</p>
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Reservation FAQ (after Visit Us) */}
        <section id="faq" className="mx-auto mt-12 w-full max-w-3xl scroll-mt-24 px-4 sm:mt-16 sm:px-6 lg:px-8" aria-label="Reservation questions">
          <div className="text-center">
            <p className="text-accent text-xs font-extrabold uppercase tracking-[0.2em]">Good to Know</p>
            <h2 className="text-heading mt-1.5 text-2xl font-extrabold tracking-tight sm:text-3xl">Reservation FAQ</h2>
          </div>
          <div className="mt-6 space-y-3">
            {FAQS.map((faq) => (
              <details key={faq.id} className="surface-card shadow-soft group open:shadow-lift px-5 py-1">
                <summary className="text-heading flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 text-sm font-extrabold [&::-webkit-details-marker]:hidden">
                  {faq.question}
                  <span
                    className="bg-lavender-light text-heading flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-base transition-transform group-open:rotate-45"
                    aria-hidden="true"
                  >
                    +
                  </span>
                </summary>
                <p className="text-secondary pb-4 text-sm leading-6">{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>

        {/* About Us (at the bottom) */}
        <section id="about-us" className="mx-auto mt-12 w-full max-w-6xl scroll-mt-24 px-4 sm:mt-16 sm:px-6 lg:px-8" aria-label="About us">
          <div className="relative lg:flex lg:min-h-[30rem] lg:items-center lg:overflow-hidden lg:rounded-[2rem] lg:shadow-lift">
            <div className="shadow-soft aspect-[16/10] w-full overflow-hidden rounded-3xl lg:absolute lg:inset-0 lg:aspect-auto lg:rounded-none lg:shadow-none">
              <img src={restaurantImage} alt="Inside the restaurant" className="h-full w-full object-cover" loading="lazy" />
            </div>
            <div className="about-overlay pointer-events-none absolute inset-0 hidden lg:block" aria-hidden="true" />
            <div className="bg-dark text-inverse shadow-lift relative z-10 mx-4 -mt-10 rounded-3xl p-6 sm:mx-8 sm:-mt-14 sm:p-8 lg:mx-0 lg:mt-0 lg:max-w-xl lg:bg-transparent lg:p-14 lg:shadow-none">
              <p className="text-accent text-xs font-extrabold uppercase tracking-[0.2em]">Our Story</p>
              <h2 className="text-inverse mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">About Us</h2>
              <div className="bg-primary mt-4 h-1 w-12 rounded-full" />
              {RESTAURANT.about.map((paragraph) => (
                <p key={paragraph} className="text-inverse-75 mt-4 text-sm leading-7">
                  {paragraph}
                </p>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-dark text-inverse mt-16 sm:mt-24">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr]">
            <div>
              <div className="bg-surface inline-flex rounded-xl px-3.5 py-2">
                <img src={logoUrl} alt={RESTAURANT.name} className="h-7 w-auto object-contain" />
              </div>
              <p className="text-inverse-75 mt-4 max-w-sm text-sm leading-6">{RESTAURANT.tagline}</p>
              {RESTAURANT.social.length > 0 ? (
                <ul className="mt-5 flex flex-wrap gap-2">
                  {RESTAURANT.social.map((link) => (
                    <li key={link.label}>
                      <a href={link.href} target="_blank" rel="noreferrer" className="badge badge-on-dark hover:bg-inverse-12">
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div>
              <h3 className="text-accent text-xs font-extrabold uppercase tracking-[0.18em]">Explore</h3>
              <ul className="mt-4 space-y-2.5 text-sm">
                {[
                  ["home", "Home"],
                  ["menu", "Menu"],
                  ["reserve", "Reservations"],
                  ["contact", "Contact"],
                  ["faq", "FAQ"],
                  ["about-us", "About Us"],
                ].map(([id, label]) => (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => (id === "home" ? window.scrollTo({ top: 0, behavior: "smooth" }) : scrollTo(id))}
                      className="text-inverse-75 hover:text-inverse transition-colors"
                    >
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-accent text-xs font-extrabold uppercase tracking-[0.18em]">Contact</h3>
              <ul className="text-inverse-75 mt-4 space-y-2.5 text-sm">
                {[RESTAURANT.address, RESTAURANT.hours, RESTAURANT.phone, RESTAURANT.email]
                  .filter(Boolean)
                  .map((line) => (
                    <li key={line}>{line}</li>
                  ))}
              </ul>
            </div>
          </div>

          <div className="border-inverse-15 text-inverse-60 mt-10 border-t pt-6 text-xs">
            © {CURRENT_YEAR} {RESTAURANT.name}. All rights reserved.
          </div>
        </div>
      </footer>

      <Modal open={reservationsOpen} onClose={() => setReservationsOpen(false)} title="My Reservations" size="sm">
        {user ? (
          <div className="surface-muted rounded-2xl p-4">
            <p className="text-heading text-sm font-extrabold">No upcoming reservations</p>
          </div>
        ) : (
          signInPrompt("Sign in to view your reservations", () => setReservationsOpen(false))
        )}
      </Modal>

      <Modal open={historyOpen} onClose={() => setHistoryOpen(false)} title="Order History" size="sm">
        {user ? (
          <div className="surface-muted rounded-2xl p-4">
            <p className="text-heading text-sm font-extrabold">No past orders yet</p>
            <Button
              size="sm"
              variant="secondary"
              className="mt-4"
              onClick={() => {
                setHistoryOpen(false);
                scrollTo("menu");
              }}
            >
              Browse Menu
            </Button>
          </div>
        ) : (
          signInPrompt("Sign in to view your order history", () => setHistoryOpen(false))
        )}
      </Modal>
    </div>
  );
}
