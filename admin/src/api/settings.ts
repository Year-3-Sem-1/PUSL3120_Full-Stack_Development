import type { RestaurantSettings, UpdateRestaurantSettingsInput } from "../types/settings.ts";
import { apiRequest } from "./client.ts";

export async function getRestaurantSettings(): Promise<RestaurantSettings> {
  const data = await apiRequest<{ settings: RestaurantSettings }>("/api/admin/settings");
  return data.settings;
}

export async function updateRestaurantSettings(input: UpdateRestaurantSettingsInput): Promise<RestaurantSettings> {
  const data = await apiRequest<{ settings: RestaurantSettings }>("/api/admin/settings", {
    method: "PATCH",
    body: input,
  });
  return data.settings;
}
