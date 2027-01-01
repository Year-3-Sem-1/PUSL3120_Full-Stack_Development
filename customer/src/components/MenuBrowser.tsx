import { useEffect, useMemo, useState } from "react";
import type { TableCart } from "../api/cart.ts";
import { Button, ImagePlaceholder, MenuItemCard } from "./ui/index.ts";

interface MenuCategory {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
}

interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  priceLkr: number;
  imageUrl: string | null;
  dietaryTags: string[];
  isAvailable: boolean;
}

export interface MenuCartControls {
  cart: TableCart | null;
  busyKey: string | null;
  onAdd: (menuItemId: string) => void;
  onUpdateQuantity: (cartItemId: string, quantity: number) => void;
}

interface MenuBrowserProps {
  cartControls?: MenuCartControls;
}

const PAGE_SIZE = 9;

async function fetchPublicData<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    credentials: "omit",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) throw new Error(`Menu request failed (${response.status}).`);
  return (await response.json()) as T;
}

export function MenuBrowser({ cartControls }: MenuBrowserProps = {}) {
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadMenu() {
      setLoading(true);
      setError("");
      try {
        const [categoryData, itemData] = await Promise.all([
          fetchPublicData<{ categories: MenuCategory[] }>("/api/menu/categories", controller.signal),
          fetchPublicData<{ items: MenuItem[] }>("/api/menu/items", controller.signal),
        ]);
        setCategories(categoryData.categories.filter((category) => category.isActive));
        setItems(itemData.items.filter((item) => item.isAvailable));
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "We could not load the menu.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadMenu();
    return () => controller.abort();
  }, []);

  const visibleItems = useMemo(
    () => items.filter((item) => selectedCategories.length === 0 || selectedCategories.includes(item.categoryId)),
    [items, selectedCategories],
  );
  const pageCount = Math.max(1, Math.ceil(visibleItems.length / PAGE_SIZE));
  const pageItems = visibleItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const categoryName = (categoryId: string) => categories.find((category) => category.id === categoryId)?.name ?? "Menu";

  const cartItemByMenuId = useMemo(() => {
    const map = new Map<string, { id: string; quantity: number }>();
    for (const item of cartControls?.cart?.items ?? []) {
      if (item.menuItemId) map.set(item.menuItemId, { id: item.id, quantity: item.quantity });
    }
    return map;
  }, [cartControls?.cart?.items]);

  const toggleCategory = (categoryId: string) => {
    setSelectedCategories((current) =>
      current.includes(categoryId) ? current.filter((id) => id !== categoryId) : [...current, categoryId],
    );
    setPage(1);
  };

  const clearCategories = () => {
    setSelectedCategories([]);
    setPage(1);
  };

  const renderCartAction = (item: MenuItem) => {
    if (!cartControls?.cart) return undefined;
    const { cart, busyKey, onAdd, onUpdateQuantity } = cartControls;
    if (cart.status === "in-checkout") {
      return <span className="badge badge-neutral">In checkout</span>;
    }
    if (cart.status !== "open") return undefined;

    const existing = cartItemByMenuId.get(item.id);
    if (!existing) {
      return (
        <Button
          size="sm"
          loading={busyKey === `add:${item.id}`}
          disabled={busyKey !== null}
          onClick={() => onAdd(item.id)}
        >
          + Add
        </Button>
      );
    }

    const busy = busyKey !== null;
    return (
      <div className="border-lavender bg-surface flex items-center gap-1 rounded-full border p-1">
        <button
          type="button"
          aria-label={`Decrease quantity of ${item.name}`}
          disabled={busy}
          onClick={() => onUpdateQuantity(existing.id, existing.quantity - 1)}
          className="btn btn-secondary h-7 w-7 rounded-full p-0 text-sm font-extrabold"
        >
          −
        </button>
        <span className="text-heading min-w-6 text-center text-xs font-extrabold tabular-nums">
          {existing.quantity}
        </span>
        <button
          type="button"
          aria-label={`Increase quantity of ${item.name}`}
          disabled={busy || existing.quantity >= 50}
          onClick={() => onUpdateQuantity(existing.id, existing.quantity + 1)}
          className="btn btn-primary h-7 w-7 rounded-full p-0 text-sm font-extrabold"
        >
          +
        </button>
      </div>
    );
  };

  return (
    <>
      <section className="mt-8" aria-label="Filter menu by category">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            aria-pressed={selectedCategories.length === 0}
            onClick={clearCategories}
            className={`btn btn-sm ${selectedCategories.length === 0 ? "btn-primary" : "btn-secondary"}`}
          >
            All categories
          </button>
          {categories.map((category) => {
            const active = selectedCategories.includes(category.id);
            return (
              <button
                key={category.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleCategory(category.id)}
                className={`btn btn-sm ${active ? "btn-primary" : "btn-secondary"}`}
              >
                {category.name}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-secondary text-sm" aria-live="polite">
            {loading ? "Loading dishes…" : `${visibleItems.length} ${visibleItems.length === 1 ? "dish" : "dishes"}`}
            {selectedCategories.length > 0
              ? ` · ${selectedCategories.map(categoryName).join(", ")}`
              : " · Full menu"}
          </p>
          {selectedCategories.length > 0 ? (
            <button type="button" onClick={clearCategories} className="text-heading text-sm font-bold underline underline-offset-4">
              Clear filters
            </button>
          ) : null}
        </div>
      </section>

      {error ? (
        <div role="alert" className="alert alert-error mt-6">
          <p className="font-extrabold">The menu could not be loaded.</p>
          <p className="mt-1">{error}</p>
        </div>
      ) : loading ? (
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading menu">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="surface-card overflow-hidden rounded-3xl">
              <div className="bg-lavender-light aspect-[4/3] animate-pulse" />
              <div className="space-y-3 p-5">
                <div className="bg-lavender-light h-4 w-2/3 animate-pulse rounded" />
                <div className="bg-lavender-light h-3 w-full animate-pulse rounded" />
                <div className="bg-lavender-light h-3 w-1/2 animate-pulse rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : pageItems.length === 0 ? (
        <div className="surface-muted mt-6 rounded-3xl p-10 text-center">
          <div className="mx-auto h-24 max-w-40 overflow-hidden rounded-2xl"><ImagePlaceholder label="Menu" /></div>
          <h2 className="text-heading mt-4 text-lg font-extrabold">No dishes here yet</h2>
          <p className="text-secondary mt-1 text-sm">Try another category or browse the full menu.</p>
        </div>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {pageItems.map((item) => (
              <MenuItemCard
                key={item.id}
                title={item.name}
                description={item.description}
                price={item.priceLkr}
                category={categoryName(item.categoryId)}
                dietary={item.dietaryTags.join(" · ") || undefined}
                imageUrl={item.imageUrl ?? undefined}
                action={renderCartAction(item)}
              />
            ))}
          </div>
          {pageCount > 1 ? (
            <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Menu pages">
              <button type="button" className="btn btn-secondary btn-sm" disabled={page === 1} onClick={() => setPage((current) => current - 1)}>
                Previous
              </button>
              <span className="text-heading min-w-24 text-center text-sm font-bold" aria-live="polite">
                Page {page} of {pageCount}
              </span>
              <button type="button" className="btn btn-secondary btn-sm" disabled={page === pageCount} onClick={() => setPage((current) => current + 1)}>
                Next
              </button>
            </nav>
          ) : null}
        </>
      )}
    </>
  );
}
