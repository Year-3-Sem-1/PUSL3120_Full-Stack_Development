import type {
  CreateMenuCategoryInput,
  CreateMenuItemInput,
  ListMenuItemsResponse,
  MenuCategory,
  MenuItem,
  StockFilter,
  UpdateMenuCategoryInput,
  UpdateMenuItemInput,
} from "../types/menu.ts";
import { apiRequest } from "./client.ts";

function toQueryString(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, value);
    }
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : "";
}

function resourcePath(base: string, id: string): string {
  return `${base}/${encodeURIComponent(id)}`;
}

export interface ListMenuItemsParams {
  categoryId?: string;
  stock?: StockFilter;
  search?: string;
}

export async function listMenuCategories(): Promise<MenuCategory[]> {
  const data = await apiRequest<{ categories: MenuCategory[] }>("/api/admin/menu/categories");
  return data.categories;
}

export async function createMenuCategory(input: CreateMenuCategoryInput): Promise<MenuCategory> {
  const data = await apiRequest<{ category: MenuCategory }>("/api/admin/menu/categories", {
    method: "POST",
    body: input,
  });
  return data.category;
}

export async function updateMenuCategory(id: string, input: UpdateMenuCategoryInput): Promise<MenuCategory> {
  const data = await apiRequest<{ category: MenuCategory }>(resourcePath("/api/admin/menu/categories", id), {
    method: "PATCH",
    body: input,
  });
  return data.category;
}

export async function reorderMenuCategories(categoryIds: string[]): Promise<MenuCategory[]> {
  const data = await apiRequest<{ categories: MenuCategory[] }>("/api/admin/menu/categories/reorder", {
    method: "PATCH",
    body: { categoryIds },
  });
  return data.categories;
}

export function deleteMenuCategory(id: string) {
  return apiRequest<{ deletedId: string }>(resourcePath("/api/admin/menu/categories", id), {
    method: "DELETE",
  });
}

export function listMenuItems(params: ListMenuItemsParams = {}): Promise<ListMenuItemsResponse> {
  return apiRequest<ListMenuItemsResponse>(
    `/api/admin/menu/items${toQueryString({
      categoryId: params.categoryId,
      stock: params.stock ?? "all",
      search: params.search,
    })}`,
  );
}

export async function createMenuItem(input: CreateMenuItemInput): Promise<MenuItem> {
  const data = await apiRequest<{ item: MenuItem }>("/api/admin/menu/items", {
    method: "POST",
    body: input,
  });
  return data.item;
}

export async function updateMenuItem(id: string, input: UpdateMenuItemInput): Promise<MenuItem> {
  const data = await apiRequest<{ item: MenuItem }>(resourcePath("/api/admin/menu/items", id), {
    method: "PATCH",
    body: input,
  });
  return data.item;
}

export function deleteMenuItem(id: string) {
  return apiRequest<{ deletedId: string }>(resourcePath("/api/admin/menu/items", id), {
    method: "DELETE",
  });
}

export async function uploadMenuImage(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("image", file);
  const data = await apiRequest<{ imageUrl: string }>("/api/admin/menu/images", {
    method: "POST",
    body: formData,
  });
  return data.imageUrl;
}
