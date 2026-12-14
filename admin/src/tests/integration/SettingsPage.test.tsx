import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as settingsApi from "../../api/settings.ts";
import type { RestaurantSettings } from "../../types/settings.ts";
import { renderWithProviders } from "../test-utils.tsx";
import { SettingsPage } from "../../pages/SettingsPage.tsx";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

vi.mock("../../api/settings.ts", () => ({
  getRestaurantSettings: vi.fn(),
  updateRestaurantSettings: vi.fn(),
}));

const restaurantSettings: RestaurantSettings = {
  id: "settings-1",
  name: "Restora",
  timezone: "Asia/Colombo",
  currency: "LKR",
  bookingHours: [{ weekday: 1, startMinute: 600, endMinute: 1380 }],
  defaultVisitMinutes: 90,
  minReservationMinutes: 30,
  maxReservationMinutes: 180,
  noShowWarningMinutes: 10,
  noShowCancelMinutes: 20,
  freeSplitTurnSeconds: 30,
  createdAt: null,
  updatedAt: null,
};

function renderSettingsPage() {
  return renderWithProviders(<SettingsPage />, { route: "/settings" });
}

async function waitForSettings() {
  expect(await screen.findByRole("button", { name: "Save Settings" })).toBeInTheDocument();
}

function dayRow(label: string): HTMLElement {
  const row = screen.getByRole("switch", { name: `${label} status` }).closest("tr");
  if (!row) throw new Error(`Could not find the ${label} schedule row`);
  return row;
}

function settingsForm(): HTMLFormElement {
  const form = screen.getByRole("button", { name: "Save Settings" }).closest("form");
  if (!form) throw new Error("Could not find the settings form");
  return form;
}

describe("SettingsPage validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(settingsApi.getRestaurantSettings).mockResolvedValue(restaurantSettings);
    vi.mocked(settingsApi.updateRestaurantSettings).mockResolvedValue(restaurantSettings);
  });

  it("rejects a visit duration outside the supported range", async () => {
    const user = userEvent.setup();
    renderSettingsPage();
    await waitForSettings();

    const duration = screen.getByLabelText("Default Table Visit Duration (Minutes)");
    await user.clear(duration);
    await user.type(duration, "5");
    fireEvent.submit(settingsForm());

    expect(
      await screen.findByText("Session duration values must be whole numbers between 15 and 480 minutes."),
    ).toBeInTheDocument();
    expect(settingsApi.updateRestaurantSettings).not.toHaveBeenCalled();
  });

  it("requires the no-show cancel delay to be greater than the warning delay", async () => {
    const user = userEvent.setup();
    renderSettingsPage();
    await waitForSettings();

    const warning = screen.getByLabelText("No-Show Email Warning Delay (Minutes)");
    const cancel = screen.getByLabelText("No-Show Auto-Cancel Time (Minutes)");
    await user.clear(warning);
    await user.type(warning, "25");
    await user.clear(cancel);
    await user.type(cancel, "20");
    await user.click(screen.getByRole("button", { name: "Save Settings" }));

    expect(await screen.findByText("No-show cancel delay must be greater than warning delay.")).toBeInTheDocument();
    expect(settingsApi.updateRestaurantSettings).not.toHaveBeenCalled();
  });

  it("rejects a split-turn timer outside 10 to 300 seconds", async () => {
    const user = userEvent.setup();
    renderSettingsPage();
    await waitForSettings();

    const timer = screen.getByLabelText("Free-Queue Split Turn Timer (Seconds)");
    await user.clear(timer);
    await user.type(timer, "5");
    fireEvent.submit(settingsForm());

    expect(
      await screen.findByText("Free-queue split turn timer must be between 10 and 300 seconds."),
    ).toBeInTheDocument();
    expect(settingsApi.updateRestaurantSettings).not.toHaveBeenCalled();
  });

  it("rejects an operating day whose closing time is before its opening time", async () => {
    const user = userEvent.setup();
    renderSettingsPage();
    await waitForSettings();

    const sundaySwitch = screen.getByRole("switch", { name: "Sunday status" });
    await user.click(sundaySwitch);

    const inputs = dayRow("Sunday").querySelectorAll<HTMLInputElement>('input[type="time"]');
    fireEvent.change(inputs[0], { target: { value: "18:00" } });
    fireEvent.change(inputs[1], { target: { value: "09:00" } });
    await user.click(screen.getByRole("button", { name: "Save Settings" }));

    expect(await screen.findByText("Check opening and closing times for Sunday.")).toBeInTheDocument();
    expect(settingsApi.updateRestaurantSettings).not.toHaveBeenCalled();
  });
});

describe("SettingsPage user interactions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(settingsApi.getRestaurantSettings).mockResolvedValue(restaurantSettings);
    vi.mocked(settingsApi.updateRestaurantSettings).mockResolvedValue(restaurantSettings);
  });

  it("toggles a day open and enabled its time inputs", async () => {
    const user = userEvent.setup();
    renderSettingsPage();
    await waitForSettings();

    const sundaySwitch = screen.getByRole("switch", { name: "Sunday status" });
    expect(sundaySwitch).toHaveAttribute("aria-checked", "false");
    expect(dayRow("Sunday").querySelector('input[type="time"]')).toBeDisabled();

    await user.click(sundaySwitch);

    expect(sundaySwitch).toHaveAttribute("aria-checked", "true");
    expect(dayRow("Sunday").querySelector('input[type="time"]')).toBeEnabled();
  });

  it("closes a day and disables its time inputs", async () => {
    const user = userEvent.setup();
    renderSettingsPage();
    await waitForSettings();

    const mondaySwitch = screen.getByRole("switch", { name: "Monday status" });
    expect(mondaySwitch).toHaveAttribute("aria-checked", "true");
    expect(dayRow("Monday").querySelector('input[type="time"]')).toBeEnabled();

    await user.click(mondaySwitch);

    expect(mondaySwitch).toHaveAttribute("aria-checked", "false");
    expect(dayRow("Monday").querySelector('input[type="time"]')).toBeDisabled();
  });

  it("discards unsaved edits and restores the loaded values", async () => {
    const user = userEvent.setup();
    renderSettingsPage();
    await waitForSettings();

    const duration = screen.getByLabelText("Default Table Visit Duration (Minutes)");
    await user.clear(duration);
    await user.type(duration, "120");
    expect(duration).toHaveValue(120);

    await user.click(screen.getByRole("button", { name: "Discard Changes" }));

    expect(duration).toHaveValue(90);
  });

  it("saves the edited settings with the weekly operating hours", async () => {
    const user = userEvent.setup();
    vi.mocked(settingsApi.updateRestaurantSettings).mockResolvedValue({
      ...restaurantSettings,
      defaultVisitMinutes: 120,
    });
    renderSettingsPage();
    await waitForSettings();

    const duration = screen.getByLabelText("Default Table Visit Duration (Minutes)");
    await user.clear(duration);
    await user.type(duration, "120");
    await user.click(screen.getByRole("button", { name: "Save Settings" }));

    await waitFor(() => {
      expect(settingsApi.updateRestaurantSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Restora",
          timezone: "Asia/Colombo",
          currency: "LKR",
          defaultVisitMinutes: 120,
          bookingHours: [{ weekday: 1, startMinute: 600, endMinute: 1380 }],
        }),
        expect.anything(),
      );
    });
  });

  it("keeps Monday open in the saved payload after Sunday is enabled", async () => {
    const user = userEvent.setup();
    renderSettingsPage();
    await waitForSettings();

    await user.click(screen.getByRole("switch", { name: "Sunday status" }));
    await user.click(screen.getByRole("button", { name: "Save Settings" }));

    await waitFor(() => {
      expect(settingsApi.updateRestaurantSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingHours: expect.arrayContaining([
            expect.objectContaining({ weekday: 0, startMinute: 600, endMinute: 1380 }),
            expect.objectContaining({ weekday: 1, startMinute: 600, endMinute: 1380 }),
          ]),
        }),
        expect.anything(),
      );
    });
  });
});

describe("SettingsPage loading states", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows a loading message before the settings arrive", () => {
    vi.mocked(settingsApi.getRestaurantSettings).mockReturnValue(new Promise(() => {}));
    renderSettingsPage();

    expect(screen.getByText("Loading restaurant settings...")).toBeInTheDocument();
  });

  it("does not show the form while settings are loading", () => {
    vi.mocked(settingsApi.getRestaurantSettings).mockReturnValue(new Promise(() => {}));
    renderSettingsPage();

    expect(screen.queryByRole("button", { name: "Save Settings" })).not.toBeInTheDocument();
  });
});
