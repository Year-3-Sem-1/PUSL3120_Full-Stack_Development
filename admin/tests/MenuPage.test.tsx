import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api/client.ts";
import { MenuPage } from "../src/pages/MenuPage.tsx";
import type { MenuCategory, MenuItem } from "../src/types/menu.ts";

const mockMenuApi = vi.hoisted(() => ({
  listMenuCategories: vi.fn(),
  createMenuCategory: vi.fn(),
  updateMenuCategory: vi.fn(),
  reorderMenuCategories: vi.fn(),
  deleteMenuCategory: vi.fn(),
  listMenuItems: vi.fn(),
  createMenuItem: vi.fn(),
  updateMenuItem: vi.fn(),
  deleteMenuItem: vi.fn(),
  uploadMenuImage: vi.fn(),
}));

const mockToast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock("../src/api/menu.ts", () => mockMenuApi);
vi.mock("sonner", () => ({ toast: mockToast }));

const sampleCategories: MenuCategory[] = [
  {
    id: "cat-1",
    name: "Starters",
    slug: "starters",
    displayOrder: 0,
    isActive: true,
    itemCount: 1,
    inStockCount: 1,
    createdAt: "2026-12-13T10:00:00.000Z",
    updatedAt: "2026-12-13T10:00:00.000Z",
  },
  {
    id: "cat-2",
    name: "Main Courses",
    slug: "main-courses",
    displayOrder: 1,
    isActive: true,
    itemCount: 2,
    inStockCount: 1,
    createdAt: "2026-12-13T10:00:00.000Z",
    updatedAt: "2026-12-13T10:00:00.000Z",
  },
];

const sampleDishes: MenuItem[] = [
  {
    id: "dish-1",
    categoryId: "cat-1",
    name: "Crispy Calamari",
    description: "Lightly spiced calamari rings",
    priceLkr: 950,
    imageUrl: null,
    dietaryTags: ["Popular"],
    isAvailable: true,
    createdAt: "2026-12-13T10:00:00.000Z",
    updatedAt: "2026-12-13T10:00:00.000Z",
  },
  {
    id: "dish-2",
    categoryId: "cat-2",
    name: "Chicken Kottu",
    description: "Traditional shredded parotta with chicken and spiced gravy.",
    priceLkr: 1450,
    imageUrl: "https://mywebappimages.blob.core.windows.net/images/menu/kottu.jpg",
    dietaryTags: ["Spicy", "Popular"],
    isAvailable: true,
    createdAt: "2026-12-13T10:00:00.000Z",
    updatedAt: "2026-12-13T10:00:00.000Z",
  },
  {
    id: "dish-3",
    categoryId: "cat-2",
    name: "Spicy Mutton Curry",
    description: "Tender mutton slow-cooked in Sri Lankan spices.",
    priceLkr: 1850,
    imageUrl: null,
    dietaryTags: ["Spicy"],
    isAvailable: false,
    createdAt: "2026-12-13T10:00:00.000Z",
    updatedAt: "2026-12-13T10:00:00.000Z",
  },
];

function renderMenuPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MenuPage />
    </QueryClientProvider>,
  );
}

describe("MenuPage Interactions & Form Validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMenuApi.listMenuCategories.mockResolvedValue(sampleCategories);
    mockMenuApi.listMenuItems.mockImplementation(
      async ({ categoryId, stock = "all", search }: { categoryId?: string; stock?: string; search?: string }) => {
        const byCat = sampleDishes.filter((d) => !categoryId || d.categoryId === categoryId);
        const bySearch = search
          ? byCat.filter((d) => d.name.toLowerCase().includes(search.toLowerCase()))
          : byCat;
        const filtered = bySearch.filter((d) => {
          if (stock === "in_stock") return d.isAvailable;
          if (stock === "sold_out") return !d.isAvailable;
          return true;
        });
        return {
          items: filtered,
          counts: {
            all: bySearch.length,
            inStock: bySearch.filter((d) => d.isAvailable).length,
            soldOut: bySearch.filter((d) => !d.isAvailable).length,
          },
        };
      },
    );
  });

  // FE-MENU-01
  it("switches categories, debounces dish search, and filters by stock pills", async () => {
    const user = userEvent.setup();
    renderMenuPage();

    await screen.findByText("Crispy Calamari");

    await user.click(screen.getByRole("button", { name: /^Main Courses/i }));
    await screen.findByText("Chicken Kottu");
    expect(screen.getByText("Spicy Mutton Curry")).toBeInTheDocument();

    const filterGroup = screen.getByRole("group", { name: "Filter dishes by stock" });
    await user.click(within(filterGroup).getByRole("button", { name: /Sold Out/i }));
    await waitFor(() => {
      expect(mockMenuApi.listMenuItems).toHaveBeenLastCalledWith({
        categoryId: "cat-2",
        stock: "sold_out",
        search: undefined,
      });
    });
    expect(screen.queryByText("Chicken Kottu")).not.toBeInTheDocument();
    expect(screen.getByText("Spicy Mutton Curry")).toBeInTheDocument();

    await user.click(within(filterGroup).getByRole("button", { name: /All/i }));
    const searchInput = screen.getByPlaceholderText("Search dishes...");
    await user.type(searchInput, "Kottu");

    await waitFor(() => {
      expect(mockMenuApi.listMenuItems).toHaveBeenLastCalledWith({
        categoryId: "cat-2",
        stock: "all",
        search: "Kottu",
      });
    });
  });

  // FE-MENU-02
  it("toggles dish stock immediately and rolls back optimistic UI if API fails", async () => {
    const user = userEvent.setup();
    let rejectToggle!: (err: unknown) => void;
    mockMenuApi.updateMenuItem.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectToggle = reject;
        }),
    );

    renderMenuPage();
    await screen.findByText("Crispy Calamari");

    const toggle = screen.getByRole("switch", { name: "Toggle stock availability for Crispy Calamari" });
    expect(toggle).toBeChecked();

    await user.click(toggle);
    expect(mockMenuApi.updateMenuItem).toHaveBeenCalledWith("dish-1", { isAvailable: false });
    expect(toggle).not.toBeChecked();

    rejectToggle(new ApiError(500, "INTERNAL_ERROR"));
    await waitFor(() => {
      expect(toggle).toBeChecked();
      expect(mockToast.error).toHaveBeenCalledWith("Stock update failed", expect.any(Object));
    });
  });

  // FE-MENU-03
  it("validates category form inputs and auto-generates slug on create", async () => {
    const user = userEvent.setup();
    mockMenuApi.createMenuCategory.mockResolvedValue({
      id: "cat-3",
      name: "Seafood Specials",
      slug: "seafood-specials",
      displayOrder: 2,
      isActive: true,
      itemCount: 0,
      inStockCount: 0,
      createdAt: "2026-12-13T10:00:00.000Z",
      updatedAt: "2026-12-13T10:00:00.000Z",
    });

    renderMenuPage();
    await screen.findByText("Crispy Calamari");

    await user.click(screen.getByRole("button", { name: "+ Add Category" }));
    const dialog = screen.getByRole("dialog");

    await user.click(within(dialog).getByRole("button", { name: "Create category" }));
    expect(await within(dialog).findByText("Enter a category name.")).toBeInTheDocument();
    expect(mockMenuApi.createMenuCategory).not.toHaveBeenCalled();

    const nameInput = within(dialog).getByLabelText(/Category name/i);
    await user.type(nameInput, "Seafood Specials");

    const slugInput = within(dialog).getByLabelText(/URL slug/i);
    expect(slugInput).toHaveValue("seafood-specials");

    await user.clear(slugInput);
    await user.type(slugInput, "Bad Slug!");
    await user.click(within(dialog).getByRole("button", { name: "Create category" }));
    expect(
      await within(dialog).findByText("Use lowercase letters, numbers, and hyphens only."),
    ).toBeInTheDocument();

    await user.clear(slugInput);
    await user.type(slugInput, "seafood-specials");
    await user.click(within(dialog).getByRole("button", { name: "Create category" }));

    await waitFor(() => {
      expect(mockMenuApi.createMenuCategory).toHaveBeenCalledTimes(1);
    });
    expect(mockMenuApi.createMenuCategory.mock.calls[0][0]).toEqual({
      name: "Seafood Specials",
      slug: "seafood-specials",
      isActive: true,
    });
  });

  // FE-MENU-04
  it("supports keyboard grab-move-drop and Escape cancel for category reordering", async () => {
    const user = userEvent.setup();
    mockMenuApi.reorderMenuCategories.mockResolvedValue([sampleCategories[1], sampleCategories[0]]);

    renderMenuPage();
    await screen.findByText("Crispy Calamari");

    const startersHandle = screen.getByRole("button", { name: "Reorder Starters" });
    startersHandle.focus();

    await user.keyboard(" ");
    expect(startersHandle).toHaveAttribute("aria-pressed", "true");

    await user.keyboard("{ArrowDown}");
    await user.keyboard("{Escape}");
    expect(mockMenuApi.reorderMenuCategories).not.toHaveBeenCalled();
    expect(startersHandle).toHaveAttribute("aria-pressed", "false");

    await user.keyboard(" ");
    await user.keyboard("{ArrowDown}");
    await user.keyboard(" ");

    await waitFor(() => {
      expect(mockMenuApi.reorderMenuCategories).toHaveBeenCalledTimes(1);
    });
    expect(mockMenuApi.reorderMenuCategories.mock.calls[0][0]).toEqual(["cat-2", "cat-1"]);
  });

  // FE-MENU-05
  it("validates dish price and URL fields, manages dietary tags, and creates a dish", async () => {
    const user = userEvent.setup();
    mockMenuApi.createMenuItem.mockResolvedValue({
      id: "dish-4",
      categoryId: "cat-1",
      name: "Paneer Masala",
      description: "Rich tomato gravy",
      priceLkr: 1200,
      imageUrl: null,
      dietaryTags: ["Vegetarian", "Nut-Free"],
      isAvailable: true,
      createdAt: "2026-12-13T10:00:00.000Z",
      updatedAt: "2026-12-13T10:00:00.000Z",
    });

    renderMenuPage();
    await screen.findByText("Crispy Calamari");

    await user.click(screen.getByRole("button", { name: "+ Add Dish" }));
    const dialog = screen.getByRole("dialog");

    await user.type(within(dialog).getByLabelText(/Price \(LKR\)/i), "-25");
    await user.type(within(dialog).getByLabelText(/Dish thumbnail URL/i), "ftp://invalid.test/img.jpg");
    await user.click(within(dialog).getByRole("button", { name: "Add dish" }));

    expect(await within(dialog).findByText("Enter a dish name.")).toBeInTheDocument();
    expect(
      await within(dialog).findByText("Enter a valid amount between 0 and 1,000,000."),
    ).toBeInTheDocument();
    expect(
      await within(dialog).findByText("Enter a valid http:// or https:// image URL."),
    ).toBeInTheDocument();
    expect(mockMenuApi.createMenuItem).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText(/Dish name/i), "Paneer Masala");
    const priceInput = within(dialog).getByLabelText(/Price \(LKR\)/i);
    await user.clear(priceInput);
    await user.type(priceInput, "1200");
    await user.clear(within(dialog).getByLabelText(/Dish thumbnail URL/i));
    await user.type(within(dialog).getByLabelText(/Description/i), "Rich tomato gravy");

    await user.click(within(dialog).getByRole("button", { name: "+ Vegetarian" }));
    await user.type(within(dialog).getByPlaceholderText(/Add custom tag/i), "Nut-Free{Enter}");

    await user.click(within(dialog).getByRole("button", { name: "Add dish" }));

    await waitFor(() => {
      expect(mockMenuApi.createMenuItem).toHaveBeenCalledTimes(1);
    });
    expect(mockMenuApi.createMenuItem.mock.calls[0][0]).toEqual({
      categoryId: "cat-1",
      name: "Paneer Masala",
      description: "Rich tomato gravy",
      priceLkr: 1200,
      imageUrl: null,
      dietaryTags: ["Vegetarian", "Nut-Free"],
      isAvailable: true,
    });
  });

  // FE-MENU-06
  it("validates uploaded image files, shows instant preview, uploads to Azure, and allows removal", async () => {
    const user = userEvent.setup();
    const azureUrl = "https://mywebappimages.blob.core.windows.net/images/menu/dish.png";
    mockMenuApi.uploadMenuImage.mockResolvedValue(azureUrl);

    renderMenuPage();
    await screen.findByText("Crispy Calamari");

    await user.click(screen.getByRole("button", { name: "+ Add Dish" }));
    const dialog = screen.getByRole("dialog");
    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const invalidFile = new File(["<svg/>"], "icon.svg", { type: "image/svg+xml" });
    fireEvent.change(fileInput, { target: { files: [invalidFile] } });
    expect(await within(dialog).findByText("Upload a JPG, PNG, WebP, GIF, or AVIF image.")).toBeInTheDocument();
    expect(mockMenuApi.uploadMenuImage).not.toHaveBeenCalled();

    const validFile = new File(["png-bytes"], "dish.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(mockMenuApi.uploadMenuImage).toHaveBeenCalledTimes(1);
    });
    expect(mockMenuApi.uploadMenuImage.mock.calls[0][0]).toBe(validFile);
    expect(within(dialog).getByLabelText(/Dish thumbnail URL/i)).toHaveValue(azureUrl);
    expect(within(dialog).getByAltText("Dish preview")).toHaveAttribute("src", azureUrl);

    await user.click(within(dialog).getByRole("button", { name: "Remove" }));
    expect(within(dialog).getByLabelText(/Dish thumbnail URL/i)).toHaveValue("");
    expect(within(dialog).queryByAltText("Dish preview")).not.toBeInTheDocument();
  });

  // FE-MENU-07
  it("edits an existing dish and requires confirmation before deleting a dish", async () => {
    const user = userEvent.setup();
    mockMenuApi.updateMenuItem.mockResolvedValue({ ...sampleDishes[0], priceLkr: 1100 });
    mockMenuApi.deleteMenuItem.mockResolvedValue({ deletedId: "dish-1" });

    renderMenuPage();
    await screen.findByText("Crispy Calamari");

    await user.click(screen.getByRole("button", { name: "Edit Crispy Calamari" }));
    const editDialog = screen.getByRole("dialog");
    const priceInput = within(editDialog).getByLabelText(/Price \(LKR\)/i);
    expect(priceInput).toHaveValue("950");

    await user.clear(priceInput);
    await user.type(priceInput, "1100");
    await user.click(within(editDialog).getByRole("button", { name: "Save dish" }));

    await waitFor(() => {
      expect(mockMenuApi.updateMenuItem).toHaveBeenCalledWith(
        "dish-1",
        expect.objectContaining({ priceLkr: 1100 }),
      );
    });

    await user.click(screen.getByRole("button", { name: "Delete Crispy Calamari" }));
    const confirmDialog = screen.getByRole("dialog");
    expect(within(confirmDialog).getByText(/Delete "Crispy Calamari"\?/i)).toBeInTheDocument();
    expect(mockMenuApi.deleteMenuItem).not.toHaveBeenCalled();

    await user.click(within(confirmDialog).getByRole("button", { name: "Delete dish" }));
    await waitFor(() => {
      expect(mockMenuApi.deleteMenuItem).toHaveBeenCalledTimes(1);
    });
    expect(mockMenuApi.deleteMenuItem.mock.calls[0][0]).toBe("dish-1");
  });
});
