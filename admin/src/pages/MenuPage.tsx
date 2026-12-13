import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { toast } from "sonner";
import { ApiError } from "../api/client.ts";
import {
  createMenuCategory,
  createMenuItem,
  deleteMenuCategory,
  deleteMenuItem,
  listMenuCategories,
  listMenuItems,
  reorderMenuCategories,
  updateMenuCategory,
  updateMenuItem,
} from "../api/menu.ts";
import { ConfirmDialog } from "../components/ConfirmDialog.tsx";
import { CategoryModal } from "../components/menu/CategoryModal.tsx";
import { DishModal } from "../components/menu/DishModal.tsx";
import { StockSwitch } from "../components/menu/StockSwitch.tsx";
import { useDebouncedValue } from "../hooks/useDebouncedValue.ts";
import type { ListMenuItemsResponse, MenuCategory, MenuItem, StockFilter } from "../types/menu.ts";
import { cn } from "../utils/cn.ts";
import { describeApiError, formatLkr } from "../utils/format.ts";

interface DragState {
  activeId: string;
  pointerId: number;
  startY: number;
  currentY: number;
  fromIndex: number;
  targetIndex: number;
}

const STOCK_FILTERS: Array<{ value: StockFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "in_stock", label: "In Stock" },
  { value: "sold_out", label: "Sold Out" },
];

function tagBadgeClass(tag: string): string {
  const lower = tag.toLowerCase();
  if (lower === "spicy" || lower === "popular" || lower === "chef's special") {
    return "badge-warning";
  }
  if (lower === "vegetarian" || lower === "vegan") {
    return "badge-success";
  }
  return "badge-neutral";
}

function DishThumbnail({ name, imageUrl }: { name: string; imageUrl: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(imageUrl) && failedUrl !== imageUrl;

  return (
    <div className="dish-thumb">
      {showImage && imageUrl ? (
        <img
          src={imageUrl}
          alt={name}
          loading="lazy"
          onError={() => setFailedUrl(imageUrl)}
          className="h-full w-full object-cover"
        />
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.6}
          className="text-secondary h-7 w-7 opacity-75"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 17h16M6 17a6 6 0 0 1 12 0M12 11V8m-2 0h4" />
        </svg>
      )}
    </div>
  );
}

function CategoriesSkeleton() {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="border-lavender rounded-2xl border bg-surface p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="skeleton h-5 w-4" />
              <div className="space-y-1.5">
                <div className="skeleton h-3.5 w-24" />
                <div className="skeleton h-2.5 w-14" />
              </div>
            </div>
            <div className="skeleton h-5 w-14 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function DishesSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="border-lavender flex items-center gap-4 rounded-2xl border bg-surface p-4">
          <div className="skeleton h-20 w-20 shrink-0 rounded-2xl" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-4 w-40" />
            <div className="skeleton h-3 w-3/4" />
            <div className="flex gap-2">
              <div className="skeleton h-5 w-14 rounded-full" />
              <div className="skeleton h-5 w-16 rounded-full" />
            </div>
          </div>
          <div className="space-y-2 text-right">
            <div className="skeleton ml-auto h-4 w-20" />
            <div className="skeleton ml-auto h-6 w-24 rounded-full" />
            <div className="skeleton ml-auto h-3 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function MenuPage() {
  const queryClient = useQueryClient();
  const searchInputId = useId();

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const debouncedSearch = useDebouncedValue(search, 250);

  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<MenuCategory | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const [dishModalOpen, setDishModalOpen] = useState(false);
  const [editingDish, setEditingDish] = useState<MenuItem | null>(null);
  const [dishError, setDishError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<
    { kind: "category"; category: MenuCategory } | { kind: "dish"; dish: MenuItem } | null
  >(null);
  const [togglingDishId, setTogglingDishId] = useState<string | null>(null);

  // Drag-and-drop and keyboard reordering state for categories
  const categoryListRef = useRef<HTMLUListElement>(null);
  const dragStateRef = useRef<DragState | null>(null);
  const handleRefs = useRef(new Map<string, HTMLButtonElement>());
  const [dragVisual, setDragVisual] = useState<{ activeId: string; offsetY: number } | null>(null);
  const [keyboardGrab, setKeyboardGrab] = useState<{
    id: string;
    initialOrder: MenuCategory[];
  } | null>(null);
  const [orderedPreview, setOrderedPreview] = useState<MenuCategory[] | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const announceTimerRef = useRef<number | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ["admin", "menu", "categories"],
    queryFn: listMenuCategories,
  });

  const categories = orderedPreview ?? categoriesQuery.data ?? [];
  const selectedCategory =
    categories.find((cat) => cat.id === selectedCategoryId) ?? categories[0] ?? null;
  const activeCategoryId = selectedCategory?.id ?? "";

  const itemsQueryKey = [
    "admin",
    "menu",
    "items",
    {
      categoryId: activeCategoryId,
      stockFilter,
      search: debouncedSearch.trim(),
    },
  ] as const;

  const itemsQuery = useQuery({
    queryKey: itemsQueryKey,
    queryFn: () =>
      listMenuItems({
        categoryId: activeCategoryId || undefined,
        stock: stockFilter,
        search: debouncedSearch.trim() || undefined,
      }),
    enabled: Boolean(activeCategoryId),
    placeholderData: keepPreviousData,
  });

  const announce = (message: string) => {
    setLiveAnnouncement("");
    if (announceTimerRef.current !== null) {
      window.clearTimeout(announceTimerRef.current);
    }
    announceTimerRef.current = window.setTimeout(() => {
      setLiveAnnouncement(message);
    }, 60);
  };

  useEffect(() => {
    return () => {
      if (announceTimerRef.current !== null) {
        window.clearTimeout(announceTimerRef.current);
      }
    };
  }, []);

  const invalidateMenu = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "menu", "categories"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "menu", "items"] });
  };

  const createCategoryMutation = useMutation({
    mutationFn: createMenuCategory,
    onSuccess: (created) => {
      toast.success(`Added category "${created.name}".`);
      setCategoryModalOpen(false);
      setEditingCategory(null);
      setCategoryError(null);
      setSelectedCategoryId(created.id);
      invalidateMenu();
    },
    onError: (error) => {
      const message =
        error instanceof ApiError
          ? describeApiError(error.code)
          : "Could not create the category. Check the API connection and try again.";
      setCategoryError(message);
      toast.error("Category creation failed", { description: message });
    },
  });

  const updateCategoryMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: { name?: string; slug?: string; isActive?: boolean } }) =>
      updateMenuCategory(id, input),
    onSuccess: (updated) => {
      toast.success(`Updated category "${updated.name}".`);
      setCategoryModalOpen(false);
      setEditingCategory(null);
      setCategoryError(null);
      invalidateMenu();
    },
    onError: (error) => {
      const message =
        error instanceof ApiError
          ? describeApiError(error.code)
          : "Could not update the category. Check the API connection and try again.";
      setCategoryError(message);
      toast.error("Category update failed", { description: message });
    },
  });

  const reorderCategoriesMutation = useMutation({
    mutationFn: reorderMenuCategories,
    onSuccess: (updatedList) => {
      queryClient.setQueryData(["admin", "menu", "categories"], updatedList);
      setOrderedPreview(null);
    },
    onError: (error) => {
      setOrderedPreview(null);
      const message =
        error instanceof ApiError
          ? describeApiError(error.code)
          : "Could not save the new category order.";
      toast.error("Reorder failed", { description: message });
    },
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: deleteMenuCategory,
    onSuccess: () => {
      toast.success("Category deleted.");
      setDeleteTarget(null);
      invalidateMenu();
    },
    onError: (error) => {
      const message =
        error instanceof ApiError
          ? describeApiError(error.code)
          : "Could not delete the category. Try again.";
      toast.error("Delete failed", { description: message });
    },
  });

  const createDishMutation = useMutation({
    mutationFn: createMenuItem,
    onSuccess: (created) => {
      toast.success(`Added "${created.name}" to the menu.`);
      setDishModalOpen(false);
      setEditingDish(null);
      setDishError(null);
      setSelectedCategoryId(created.categoryId);
      invalidateMenu();
    },
    onError: (error) => {
      const message =
        error instanceof ApiError
          ? describeApiError(error.code)
          : "Could not add the dish. Check the API connection and try again.";
      setDishError(message);
      toast.error("Add dish failed", { description: message });
    },
  });

  const updateDishMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Parameters<typeof updateMenuItem>[1] }) =>
      updateMenuItem(id, input),
    onSuccess: (updated) => {
      toast.success(`Updated "${updated.name}".`);
      setDishModalOpen(false);
      setEditingDish(null);
      setDishError(null);
      invalidateMenu();
    },
    onError: (error) => {
      const message =
        error instanceof ApiError
          ? describeApiError(error.code)
          : "Could not update the dish. Check the API connection and try again.";
      setDishError(message);
      toast.error("Update dish failed", { description: message });
    },
  });

  const toggleStockMutation = useMutation({
    mutationFn: ({ dish, isAvailable }: { dish: MenuItem; isAvailable: boolean }) =>
      updateMenuItem(dish.id, { isAvailable }),
    onMutate: async ({ dish, isAvailable }) => {
      setTogglingDishId(dish.id);
      await queryClient.cancelQueries({ queryKey: ["admin", "menu", "items"] });
      const previous = queryClient.getQueryData<ListMenuItemsResponse>(itemsQueryKey);
      if (previous) {
        const delta = isAvailable ? 1 : -1;
        const updatedItems = previous.items
          .map((item) => (item.id === dish.id ? { ...item, isAvailable } : item))
          .filter((item) => {
            if (stockFilter === "in_stock") return item.isAvailable;
            if (stockFilter === "sold_out") return !item.isAvailable;
            return true;
          });
        queryClient.setQueryData<ListMenuItemsResponse>(itemsQueryKey, {
          items: updatedItems,
          counts: {
            all: previous.counts.all,
            inStock: Math.max(0, previous.counts.inStock + delta),
            soldOut: Math.max(0, previous.counts.soldOut - delta),
          },
        });
      }
      return { previous };
    },
    onSuccess: (updated) => {
      toast.success(
        updated.isAvailable
          ? `${updated.name} is now In Stock.`
          : `${updated.name} marked Sold Out.`,
        {
          description: updated.isAvailable
            ? "Customers can now order this dish."
            : "Dish is immediately disabled on the Customer App.",
        },
      );
      invalidateMenu();
    },
    onError: (error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(itemsQueryKey, context.previous);
      }
      const message =
        error instanceof ApiError
          ? describeApiError(error.code)
          : "Could not update dish availability. Try again.";
      toast.error("Stock update failed", { description: message });
    },
    onSettled: () => {
      setTogglingDishId(null);
    },
  });

  const deleteDishMutation = useMutation({
    mutationFn: deleteMenuItem,
    onSuccess: () => {
      toast.success("Dish deleted from menu.");
      setDeleteTarget(null);
      invalidateMenu();
    },
    onError: (error) => {
      const message =
        error instanceof ApiError
          ? describeApiError(error.code)
          : "Could not delete the dish. Try again.";
      toast.error("Delete failed", { description: message });
    },
  });

  // Pointer drag-and-drop helpers following modern-web-guidance `drag-and-drop`
  const clearDropMarker = () => {
    const list = categoryListRef.current;
    if (!list) return;
    list.removeAttribute("data-drop");
    list.style.removeProperty("--drop-x");
    list.style.removeProperty("--drop-y");
    list.style.removeProperty("--drop-w");
    document.body.classList.remove("drag-active");
  };

  const updateDropMarker = (pointerY: number, fromIndex: number): number => {
    const list = categoryListRef.current;
    if (!list) return fromIndex;

    const children = Array.from(list.children) as HTMLElement[];
    if (children.length === 0) return fromIndex;

    const listRect = list.getBoundingClientRect();
    const clampedY = Math.max(listRect.top, Math.min(listRect.bottom, pointerY));
    const pointerInList = clampedY - listRect.top - list.clientTop + list.scrollTop;

    let insertBeforeIndex = children.length;
    for (let i = 0; i < children.length; i += 1) {
      const el = children[i];
      const midpoint = el.offsetTop + el.offsetHeight / 2;
      if (pointerInList < midpoint) {
        insertBeforeIndex = i;
        break;
      }
    }

    const targetIndex = insertBeforeIndex > fromIndex ? insertBeforeIndex - 1 : insertBeforeIndex;

    if (targetIndex === fromIndex) {
      list.removeAttribute("data-drop");
      return fromIndex;
    }

    let markerY: number;
    if (insertBeforeIndex === 0) {
      markerY = children[0].getBoundingClientRect().top - 4;
    } else if (insertBeforeIndex >= children.length) {
      markerY = children[children.length - 1].getBoundingClientRect().bottom + 4;
    } else {
      const prevRect = children[insertBeforeIndex - 1].getBoundingClientRect();
      const nextRect = children[insertBeforeIndex].getBoundingClientRect();
      markerY = (prevRect.bottom + nextRect.top) / 2;
    }

    list.setAttribute("data-drop", "true");
    list.style.setProperty("--drop-x", `${listRect.left + 8}px`);
    list.style.setProperty("--drop-y", `${markerY}px`);
    list.style.setProperty("--drop-w", `${Math.max(0, listRect.width - 16)}px`);

    return targetIndex;
  };

  const commitReorder = (nextList: MenuCategory[], movedCategory?: MenuCategory, newIndex?: number) => {
    setOrderedPreview(nextList);
    reorderCategoriesMutation.mutate(nextList.map((cat) => cat.id));
    if (movedCategory && newIndex !== undefined) {
      announce(`Moved ${movedCategory.name} to position ${newIndex + 1} of ${nextList.length}.`);
    }
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>, category: MenuCategory, index: number) => {
    if (event.button !== 0 || categories.length < 2 || reorderCategoriesMutation.isPending) return;
    event.preventDefault();
    event.stopPropagation();

    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    document.body.classList.add("drag-active");

    dragStateRef.current = {
      activeId: category.id,
      pointerId: event.pointerId,
      startY: event.clientY,
      currentY: event.clientY,
      fromIndex: index,
      targetIndex: index,
    };
    setDragVisual({ activeId: category.id, offsetY: 0 });
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (!state || event.pointerId !== state.pointerId) return;

    state.currentY = event.clientY;
    state.targetIndex = updateDropMarker(event.clientY, state.fromIndex);
    setDragVisual({
      activeId: state.activeId,
      offsetY: event.clientY - state.startY,
    });
  };

  const finishPointerDrag = (cancel: boolean) => {
    const state = dragStateRef.current;
    if (!state) return;

    dragStateRef.current = null;
    clearDropMarker();
    setDragVisual(null);

    if (cancel) {
      announce("Category reorder canceled.");
      return;
    }

    if (state.targetIndex !== state.fromIndex) {
      const next = [...categories];
      const [moved] = next.splice(state.fromIndex, 1);
      if (moved) {
        next.splice(state.targetIndex, 0, moved);
        commitReorder(next, moved, state.targetIndex);
      }
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (!state || event.pointerId !== state.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    finishPointerDrag(false);
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = dragStateRef.current;
    if (!state || event.pointerId !== state.pointerId) return;
    finishPointerDrag(true);
  };

  const handleDragKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    category: MenuCategory,
    index: number,
  ) => {
    if (categories.length < 2) return;

    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (keyboardGrab?.id === category.id) {
        const changed = keyboardGrab.initialOrder.some((cat, idx) => categories[idx]?.id !== cat.id);
        setKeyboardGrab(null);
        if (changed) {
          commitReorder(categories, category, index);
        } else {
          announce(`${category.name} dropped at position ${index + 1}.`);
        }
      } else {
        setKeyboardGrab({ id: category.id, initialOrder: categories });
        announce(
          `Grabbed ${category.name}, position ${index + 1} of ${categories.length}. Use Up and Down arrow keys to move, Space or Enter to drop, Escape to cancel.`,
        );
      }
      return;
    }

    if (keyboardGrab?.id !== category.id) return;

    if (event.key === "Escape") {
      event.preventDefault();
      const restored = keyboardGrab.initialOrder;
      setKeyboardGrab(null);
      setOrderedPreview(restored);
      announce(`Canceled reordering ${category.name}.`);
      window.requestAnimationFrame(() => {
        handleRefs.current.get(category.id)?.focus({ preventScroll: true });
      });
      return;
    }

    if (event.key === "ArrowUp" && index > 0) {
      event.preventDefault();
      const next = [...categories];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      setOrderedPreview(next);
      announce(`${category.name}, position ${index} of ${next.length}.`);
      window.requestAnimationFrame(() => {
        handleRefs.current.get(category.id)?.focus({ preventScroll: true });
      });
    } else if (event.key === "ArrowDown" && index < categories.length - 1) {
      event.preventDefault();
      const next = [...categories];
      [next[index + 1], next[index]] = [next[index], next[index + 1]];
      setOrderedPreview(next);
      announce(`${category.name}, position ${index + 2} of ${next.length}.`);
      window.requestAnimationFrame(() => {
        handleRefs.current.get(category.id)?.focus({ preventScroll: true });
      });
    }
  };

  useEffect(() => {
    if (!dragVisual) return;
    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && dragStateRef.current) {
        event.preventDefault();
        dragStateRef.current = null;
        clearDropMarker();
        setDragVisual(null);
        setLiveAnnouncement("Category reorder canceled.");
      }
    };
    window.addEventListener("keydown", handleWindowKeyDown);
    return () => window.removeEventListener("keydown", handleWindowKeyDown);
  }, [dragVisual]);

  const openAddCategory = () => {
    setEditingCategory(null);
    setCategoryError(null);
    setCategoryModalOpen(true);
  };

  const openEditCategory = (category: MenuCategory) => {
    setEditingCategory(category);
    setCategoryError(null);
    setCategoryModalOpen(true);
  };

  const openAddDish = () => {
    setEditingDish(null);
    setDishError(null);
    setDishModalOpen(true);
  };

  const openEditDish = (dish: MenuItem) => {
    setEditingDish(dish);
    setDishError(null);
    setDishModalOpen(true);
  };

  const items = itemsQuery.data?.items ?? [];
  const counts = itemsQuery.data?.counts ?? {
    all: selectedCategory?.itemCount ?? 0,
    inStock: selectedCategory?.inStockCount ?? 0,
    soldOut: Math.max(0, (selectedCategory?.itemCount ?? 0) - (selectedCategory?.inStockCount ?? 0)),
  };

  const filterCountFor = (filter: StockFilter): number => {
    if (filter === "in_stock") return counts.inStock;
    if (filter === "sold_out") return counts.soldOut;
    return counts.all;
  };

  return (
    <div className="space-y-6">
      {/* Screen-reader announcements for category reordering */}
      <div aria-live="polite" aria-atomic="true" className="visually-hidden">
        {liveAnnouncement}
      </div>

      <div className="surface-card menu-split-shell animate-fade-up overflow-hidden">
        {/* Left Panel: Categories */}
        <section
          aria-labelledby="categories-heading"
          className="menu-categories-pane"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="categories-heading" className="text-heading text-lg font-extrabold tracking-tight">
                Categories
              </h2>
              <p className="text-secondary mt-0.5 text-xs font-medium">
                {categories.length} {categories.length === 1 ? "Category" : "Categories"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openAddCategory}
            className="btn btn-primary btn-sm mt-3 w-full"
          >
            + Add Category
          </button>

          <div className="divider my-4" />

          {categoriesQuery.isLoading ? (
            <CategoriesSkeleton />
          ) : categoriesQuery.isError ? (
            <div role="alert" className="alert alert-error space-y-3">
              <p className="font-semibold">Could not load menu categories.</p>
              <button type="button" onClick={() => void categoriesQuery.refetch()} className="btn btn-dark btn-sm">
                Retry
              </button>
            </div>
          ) : categories.length === 0 ? (
            <div className="border-lavender rounded-2xl border border-dashed bg-surface p-5 text-center">
              <p className="text-heading text-sm font-extrabold">No categories yet</p>
              <p className="text-secondary mt-1 text-xs leading-5">
                Start by creating categories such as Starters, Main Courses, Desserts, and Beverages.
              </p>
              <button type="button" onClick={openAddCategory} className="btn btn-primary btn-sm mt-4">
                + Add Category
              </button>
            </div>
          ) : (
            <ul ref={categoryListRef} className="category-list relative space-y-2.5" aria-label="Menu categories">
              {categories.map((category, index) => {
                const isSelected = category.id === activeCategoryId;
                const isDragging = dragVisual?.activeId === category.id;
                const isGrabbed = keyboardGrab?.id === category.id;

                return (
                  <li
                    key={category.id}
                    style={
                      isDragging
                        ? {
                            transform: `translateY(${dragVisual.offsetY}px) scale(1.015)`,
                            zIndex: 20,
                            position: "relative",
                          }
                        : undefined
                    }
                    className={cn(
                      "rounded-2xl border transition-colors",
                      isSelected
                        ? "border-primary bg-primary-soft"
                        : "border-lavender bg-surface hover:border-strong",
                      (isDragging || isGrabbed) && "shadow-lg ring-2 ring-[var(--color-primary)]",
                    )}
                  >
                    <div className="flex items-center gap-2 p-3">
                      <button
                        ref={(node) => {
                          if (node) handleRefs.current.set(category.id, node);
                          else handleRefs.current.delete(category.id);
                        }}
                        type="button"
                        aria-label={`Reorder ${category.name}`}
                        aria-pressed={isGrabbed}
                        disabled={categories.length < 2}
                        onPointerDown={(event) => handlePointerDown(event, category, index)}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerCancel}
                        onKeyDown={(event) => handleDragKeyDown(event, category, index)}
                        onBlur={() => {
                          if (keyboardGrab?.id === category.id) {
                            const changed = keyboardGrab.initialOrder.some(
                              (cat, idx) => categories[idx]?.id !== cat.id,
                            );
                            setKeyboardGrab(null);
                            if (changed) commitReorder(categories, category, index);
                          }
                        }}
                        className={cn(
                          "drag-handle flex h-9 w-7 shrink-0 items-center justify-center rounded-lg transition-colors",
                          isGrabbed
                            ? "bg-primary text-on-accent"
                            : "text-secondary hover:bg-lavender-light hover:text-heading",
                        )}
                      >
                        <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className="h-4 w-4">
                          <circle cx="5.5" cy="3.5" r="1.2" />
                          <circle cx="10.5" cy="3.5" r="1.2" />
                          <circle cx="5.5" cy="8" r="1.2" />
                          <circle cx="10.5" cy="8" r="1.2" />
                          <circle cx="5.5" cy="12.5" r="1.2" />
                          <circle cx="10.5" cy="12.5" r="1.2" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCategoryId(category.id);
                          setSearch("");
                          setStockFilter("all");
                        }}
                        aria-current={isSelected ? "true" : undefined}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-1 py-0.5 text-left"
                      >
                        <span className="min-w-0">
                          <span className="text-heading block truncate text-sm font-extrabold">
                            {category.name}
                          </span>
                          <span className="text-secondary mt-0.5 block text-xs">
                            {category.itemCount} {category.itemCount === 1 ? "item" : "items"}
                          </span>
                        </span>

                        <span
                          className={cn(
                            "badge shrink-0",
                            category.isActive ? "badge-success" : "badge-outline",
                          )}
                        >
                          <span
                            className={cn(
                              "status-dot",
                              category.isActive ? "status-dot-success" : "status-dot-muted",
                            )}
                          />
                          {category.isActive ? "Active" : "Hidden"}
                        </span>
                      </button>
                    </div>

                    {isGrabbed ? (
                      <p aria-hidden="true" className="text-secondary px-3 pb-2.5 text-[0.68rem] font-semibold">
                        Arrows to move · Space to drop · Esc to cancel
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          {categories.length > 1 ? (
            <p className="text-secondary mt-4 text-[0.7rem] leading-5">
              Drag the grip handle or press <kbd className="kbd">Space</kbd> + arrow keys to reorder categories.
            </p>
          ) : null}
        </section>

        {/* Right Panel: Menu Items */}
        <section
          aria-labelledby="category-items-heading"
          className="menu-dishes-pane"
        >
          {!selectedCategory ? (
            <div className="py-16 text-center">
              <p className="text-heading text-base font-extrabold">No category selected</p>
              <p className="text-secondary mx-auto mt-1.5 max-w-md text-xs leading-5">
                Create a menu category on the left panel to begin adding dishes, setting LKR prices, and managing stock availability.
              </p>
              <button type="button" onClick={openAddCategory} className="btn btn-primary mt-5">
                + Add Category
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2
                      id="category-items-heading"
                      className="text-heading text-xl font-extrabold tracking-tight"
                    >
                      {selectedCategory.name}
                    </h2>
                    <span className={cn("badge", selectedCategory.isActive ? "badge-success" : "badge-outline")}>
                      <span
                        className={cn(
                          "status-dot",
                          selectedCategory.isActive ? "status-dot-success" : "status-dot-muted",
                        )}
                      />
                      {selectedCategory.isActive ? "Active" : "Hidden"}
                    </span>
                  </div>
                  <p className="text-secondary mt-1 text-xs font-medium">
                    ({selectedCategory.itemCount} {selectedCategory.itemCount === 1 ? "item" : "items"})
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditCategory(selectedCategory)}
                    className="btn btn-secondary btn-sm"
                  >
                    Edit Category
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ kind: "category", category: selectedCategory })}
                    className="btn btn-outline btn-sm"
                  >
                    Delete Category
                  </button>
                </div>
              </div>

              {/* Header Controls: Search + Filter Pills + Add Dish */}
              <div className="mt-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
                  <search className="min-w-0 flex-1">
                    <label htmlFor={searchInputId} className="visually-hidden">
                      Search dishes in {selectedCategory.name}
                    </label>
                    <input
                      id={searchInputId}
                      type="search"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Search dishes..."
                      className="field py-2.5"
                    />
                  </search>

                  <div className="menu-filter-group shrink-0" role="group" aria-label="Filter dishes by stock">
                    {STOCK_FILTERS.map((filter) => {
                      const active = stockFilter === filter.value;
                      return (
                        <button
                          key={filter.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setStockFilter(filter.value)}
                          className={cn("menu-filter-pill", active && "menu-filter-pill-active")}
                        >
                          <span>{filter.label}</span>
                          <span className="text-[0.68rem] opacity-75 tabular-nums">
                            {filterCountFor(filter.value)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button type="button" onClick={openAddDish} className="btn btn-primary btn-md shrink-0">
                  + Add Dish
                </button>
              </div>

              <div className="divider my-5" />

              {itemsQuery.isLoading ? (
                <DishesSkeleton />
              ) : itemsQuery.isError ? (
                <div role="alert" className="alert alert-error space-y-3">
                  <p className="font-semibold">Could not load dishes for {selectedCategory.name}.</p>
                  <button type="button" onClick={() => void itemsQuery.refetch()} className="btn btn-dark btn-sm">
                    Retry
                  </button>
                </div>
              ) : items.length === 0 ? (
                <div className="border-lavender rounded-2xl border border-dashed bg-app p-8 text-center">
                  <p className="text-heading text-sm font-extrabold">
                    {search || stockFilter !== "all"
                      ? "No matching dishes found"
                      : `No dishes in ${selectedCategory.name} yet`}
                  </p>
                  <p className="text-secondary mt-1 text-xs leading-5">
                    {search || stockFilter !== "all"
                      ? "Try clearing your search or switching the stock filter pill."
                      : "Add your first dish with LKR pricing, dietary tags, and stock status."}
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {search || stockFilter !== "all" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearch("");
                          setStockFilter("all");
                        }}
                        className="btn btn-secondary btn-sm"
                      >
                        Reset filters
                      </button>
                    ) : null}
                    <button type="button" onClick={openAddDish} className="btn btn-primary btn-sm">
                      + Add Dish
                    </button>
                  </div>
                </div>
              ) : (
                <ul className="space-y-3" aria-label={`Dishes in ${selectedCategory.name}`}>
                  {items.map((dish) => {
                    const isToggling = togglingDishId === dish.id;
                    return (
                      <li
                        key={dish.id}
                        className={cn(
                          "border-lavender rounded-2xl border bg-surface p-4 transition-colors hover:border-strong",
                          !dish.isAvailable && "bg-app/75",
                        )}
                      >
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-start gap-4">
                            <DishThumbnail name={dish.name} imageUrl={dish.imageUrl} />

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-heading truncate text-base font-extrabold tracking-tight">
                                  {dish.name}
                                </h3>
                                {!dish.isAvailable ? (
                                  <span className="badge badge-danger">Unavailable</span>
                                ) : null}
                              </div>

                              {dish.description ? (
                                <p className="text-secondary mt-1 line-clamp-2 text-xs leading-5">
                                  {dish.description}
                                </p>
                              ) : (
                                <p className="text-secondary mt-1 text-xs italic opacity-75">
                                  No description provided.
                                </p>
                              )}

                              {dish.dietaryTags.length > 0 ? (
                                <div className="mt-2.5 flex flex-wrap gap-1.5">
                                  {dish.dietaryTags.map((tag) => (
                                    <span key={tag} className={cn("badge", tagBadgeClass(tag))}>
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          </div>

                          <div className="border-lavender flex shrink-0 flex-row items-center justify-between gap-4 border-t pt-3 sm:flex-col sm:items-end sm:justify-center sm:border-t-0 sm:pt-0">
                            <p className="text-heading text-base font-extrabold tabular-nums">
                              {formatLkr(dish.priceLkr)}
                            </p>

                            <StockSwitch
                              checked={dish.isAvailable}
                              disabled={isToggling}
                              label={`Toggle stock availability for ${dish.name}`}
                              onChange={(checked) => toggleStockMutation.mutate({ dish, isAvailable: checked })}
                            />

                            <div className="flex items-center gap-2 text-xs font-bold">
                              <button
                                type="button"
                                onClick={() => openEditDish(dish)}
                                aria-label={`Edit ${dish.name}`}
                                className="text-heading hover:text-accent transition-colors"
                              >
                                Edit
                              </button>
                              <span aria-hidden="true" className="text-secondary opacity-40">
                                |
                              </span>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ kind: "dish", dish })}
                                aria-label={`Delete ${dish.name}`}
                                className="text-secondary hover:text-heading transition-colors"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </section>
      </div>

      {/* Add / Edit Category Modal */}
      <CategoryModal
        open={categoryModalOpen}
        editingCategory={editingCategory}
        pending={createCategoryMutation.isPending || updateCategoryMutation.isPending}
        errorMessage={categoryError}
        onClose={() => {
          setCategoryModalOpen(false);
          setEditingCategory(null);
          setCategoryError(null);
        }}
        onSubmit={(values) => {
          setCategoryError(null);
          if (editingCategory) {
            updateCategoryMutation.mutate({
              id: editingCategory.id,
              input: values,
            });
          } else {
            createCategoryMutation.mutate(values);
          }
        }}
      />

      {/* Add / Edit Dish Modal */}
      <DishModal
        open={dishModalOpen}
        categories={categories}
        defaultCategoryId={activeCategoryId}
        editingDish={editingDish}
        pending={createDishMutation.isPending || updateDishMutation.isPending}
        errorMessage={dishError}
        onClose={() => {
          setDishModalOpen(false);
          setEditingDish(null);
          setDishError(null);
        }}
        onSubmit={(values) => {
          setDishError(null);
          if (editingDish) {
            updateDishMutation.mutate({
              id: editingDish.id,
              input: values,
            });
          } else {
            createDishMutation.mutate(values);
          }
        }}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title={
          deleteTarget?.kind === "category"
            ? `Delete "${deleteTarget.category.name}"?`
            : deleteTarget?.kind === "dish"
              ? `Delete "${deleteTarget.dish.name}"?`
              : "Confirm delete"
        }
        message={
          deleteTarget?.kind === "category"
            ? deleteTarget.category.itemCount > 0
              ? `"${deleteTarget.category.name}" currently has ${deleteTarget.category.itemCount} dish(es). Move or delete those dishes before deleting the category.`
              : `This permanently removes the "${deleteTarget.category.name}" category from the menu catalog.`
            : deleteTarget?.kind === "dish"
              ? `This permanently removes "${deleteTarget.dish.name}" from the menu catalog and customer app.`
              : ""
        }
        confirmLabel={deleteTarget?.kind === "category" ? "Delete category" : "Delete dish"}
        tone="danger"
        pending={deleteCategoryMutation.isPending || deleteDishMutation.isPending}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          if (deleteTarget.kind === "category") {
            deleteCategoryMutation.mutate(deleteTarget.category.id);
          } else {
            deleteDishMutation.mutate(deleteTarget.dish.id);
          }
        }}
      />
    </div>
  );
}
