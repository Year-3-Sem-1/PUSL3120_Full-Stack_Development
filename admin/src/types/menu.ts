export type StockFilter = "all" | "in_stock" | "sold_out";

export interface MenuCategory {
  id: string;
  name: string;
  slug: string;
  displayOrder: number;
  isActive: boolean;
  itemCount: number;
  inStockCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  priceLkr: number;
  imageUrl: string | null;
  dietaryTags: string[];
  isAvailable: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ListMenuItemsResponse {
  items: MenuItem[];
  counts: {
    all: number;
    inStock: number;
    soldOut: number;
  };
}

export interface CreateMenuCategoryInput {
  name: string;
  slug?: string;
  isActive?: boolean;
}

export interface UpdateMenuCategoryInput {
  name?: string;
  slug?: string;
  isActive?: boolean;
}

export interface CreateMenuItemInput {
  categoryId: string;
  name: string;
  description?: string;
  priceLkr: number;
  imageUrl?: string | null;
  dietaryTags?: string[];
  isAvailable?: boolean;
}

export interface UpdateMenuItemInput {
  categoryId?: string;
  name?: string;
  description?: string;
  priceLkr?: number;
  imageUrl?: string | null;
  dietaryTags?: string[];
  isAvailable?: boolean;
}
