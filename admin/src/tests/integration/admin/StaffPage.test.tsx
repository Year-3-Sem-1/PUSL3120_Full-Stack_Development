import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as adminApi from "../../../api/admin.ts";
import type { StaffAccount } from "../../../types/admin.ts";
import { adminUser, renderWithProviders } from "../../test-utils.tsx";
import { StaffPage } from "../../../pages/StaffPage.tsx";

jest.mock("sonner", () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warning: jest.fn(),
  },
}));

jest.mock("../../../api/admin.ts", () => ({
  listStaff: jest.fn(),
  createStaff: jest.fn(),
  updateStaff: jest.fn(),
  disableStaff: jest.fn(),
  enableStaff: jest.fn(),
  listStaffSessions: jest.fn(),
  revokeStaffSessions: jest.fn(),
  listCustomers: jest.fn(),
  updateCustomer: jest.fn(),
  disableCustomer: jest.fn(),
  enableCustomer: jest.fn(),
  listCustomerSessions: jest.fn(),
  revokeCustomerSessions: jest.fn(),
}));

const selfAdmin: StaffAccount = {
  id: adminUser.id,
  name: "Ada Admin",
  email: "ada@restora.test",
  phone: null,
  role: "admin",
  disabledAt: null,
  createdAt: "2026-01-02T10:00:00.000Z",
  updatedAt: "2026-01-02T10:00:00.000Z",
};

const kitchenStaff: StaffAccount = {
  id: "staff-2",
  name: "Kitchen Kim",
  email: "kim@restora.test",
  phone: "+94 77 123 4567",
  role: "kitchen",
  disabledAt: null,
  createdAt: "2026-01-03T10:00:00.000Z",
  updatedAt: "2026-01-03T10:00:00.000Z",
};

const disabledStaff: StaffAccount = {
  id: "staff-3",
  name: "Retired Rita",
  email: "rita@restora.test",
  phone: null,
  role: "kitchen",
  disabledAt: "2026-02-01T10:00:00.000Z",
  createdAt: "2026-01-04T10:00:00.000Z",
  updatedAt: "2026-02-01T10:00:00.000Z",
};

const staffPage = {
  users: [selfAdmin, kitchenStaff, disabledStaff],
  pagination: { page: 1, limit: 10, total: 3, totalPages: 1 },
};

function renderStaffPage() {
  return renderWithProviders(<StaffPage />, {
    route: "/staff",
    auth: { user: adminUser, accessToken: "test-access-token" },
  });
}

function rowFor(name: string): HTMLElement {
  const row = screen.getByText(name).closest("tr");
  if (!row) throw new Error(`Could not find a table row for ${name}`);
  return row;
}

async function openCreateDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Create staff account" }));
  const dialog = await screen.findByRole("dialog", { name: "Create staff account" });
  // The modal moves focus to its panel shortly after opening. Wait for that
  // before typing so focus is not stolen from the first field.
  await waitFor(() => expect(dialog).toHaveFocus());
  return dialog;
}

describe("StaffPage directory states", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(adminApi.listStaff).mockResolvedValue(staffPage);
  });

  it("renders staff roles, contact details, and account statuses", async () => {
    renderStaffPage();

    expect(await screen.findByText("Ada Admin")).toBeInTheDocument();
    expect(screen.getByText("Kitchen Kim")).toBeInTheDocument();
    expect(screen.getByText("Retired Rita")).toBeInTheDocument();

    expect(within(rowFor("Ada Admin")).getByText("Administrator")).toBeInTheDocument();
    expect(within(rowFor("Kitchen Kim")).getByText("Kitchen staff")).toBeInTheDocument();
    expect(within(rowFor("Kitchen Kim")).getByText("+94 77 123 4567")).toBeInTheDocument();
    expect(within(rowFor("Retired Rita")).getByText("Disabled")).toBeInTheDocument();
    expect(within(rowFor("Kitchen Kim")).getByText("Active")).toBeInTheDocument();
  });

  it("marks the signed-in administrator and prevents disabling their own account", async () => {
    renderStaffPage();
    await screen.findByText("Ada Admin");

    const selfRow = within(rowFor("Ada Admin"));
    expect(selfRow.getByText("You")).toBeInTheDocument();
    expect(selfRow.getByRole("button", { name: "Disable" })).toBeDisabled();

    expect(within(rowFor("Kitchen Kim")).getByRole("button", { name: "Disable" })).toBeEnabled();
  });

  it("filters the directory by role", async () => {
    const user = userEvent.setup();
    renderStaffPage();
    await screen.findByText("Ada Admin");

    await user.selectOptions(screen.getByLabelText("Role"), "admin");

    await waitFor(() => {
      expect(adminApi.listStaff).toHaveBeenLastCalledWith(
        expect.objectContaining({ role: "admin", status: "all", page: 1 }),
      );
    });
  });

  it("filters the directory by account status", async () => {
    const user = userEvent.setup();
    renderStaffPage();
    await screen.findByText("Ada Admin");

    await user.selectOptions(screen.getByLabelText("Status"), "disabled");

    await waitFor(() => {
      expect(adminApi.listStaff).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: "disabled", page: 1 }),
      );
    });
  });

  it("debounces the search term and clears filters on request", async () => {
    const user = userEvent.setup();
    renderStaffPage();
    await screen.findByText("Ada Admin");

    await user.type(screen.getByLabelText("Search directory"), "kim");

    await waitFor(
      () => {
        expect(adminApi.listStaff).toHaveBeenLastCalledWith(expect.objectContaining({ search: "kim" }));
      },
      { timeout: 2_000 },
    );

    const clearButton = await screen.findByRole("button", { name: "Clear filters" });
    await user.click(clearButton);

    expect(screen.getByLabelText("Search directory")).toHaveValue("");
    await waitFor(() => {
      expect(adminApi.listStaff).toHaveBeenLastCalledWith(expect.objectContaining({ search: undefined }));
    });
  });

  it("shows an empty state when no accounts match the filters", async () => {
    jest.mocked(adminApi.listStaff).mockResolvedValue({
      users: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    renderStaffPage();

    expect(await screen.findByText("No staff accounts match your filters")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
  });
});

describe("StaffPage create-account form validation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(adminApi.listStaff).mockResolvedValue(staffPage);
  });

  it("shows validation errors for every required field", async () => {
    const user = userEvent.setup();
    renderStaffPage();
    await screen.findByText("Ada Admin");

    const dialog = await openCreateDialog(user);
    await user.click(within(dialog).getByRole("button", { name: "Create account" }));

    expect(await within(dialog).findByText("Enter at least 2 characters.")).toBeInTheDocument();
    expect(within(dialog).getByText("Enter an email address.")).toBeInTheDocument();
    expect(within(dialog).getByText("Use at least 12 characters.")).toBeInTheDocument();
    expect(within(dialog).getByText("Confirm the new password.")).toBeInTheDocument();
    expect(adminApi.createStaff).not.toHaveBeenCalled();
  });

  it("rejects mismatched password confirmation without calling the API", async () => {
    const user = userEvent.setup();
    renderStaffPage();
    await screen.findByText("Ada Admin");

    const dialog = await openCreateDialog(user);
    await user.type(within(dialog).getByLabelText("Full name"), "New Person");
    await user.type(within(dialog).getByLabelText("Email address"), "new@restora.test");
    await user.type(within(dialog).getByLabelText("Password"), "StrongPass123");
    await user.type(within(dialog).getByLabelText("Confirm password"), "StrongPass124");

    await user.click(within(dialog).getByRole("button", { name: "Create account" }));

    expect(await within(dialog).findByText("Passwords do not match.")).toBeInTheDocument();
    expect(adminApi.createStaff).not.toHaveBeenCalled();
  });

  it("updates the password-strength feedback as the administrator types", async () => {
    const user = userEvent.setup();
    renderStaffPage();
    await screen.findByText("Ada Admin");

    const dialog = await openCreateDialog(user);

    await user.type(within(dialog).getByLabelText("Password"), "StrongPass123!");

    const passwordInput = within(dialog).getByLabelText("Password");
    expect(passwordInput).toHaveValue("StrongPass123!");
    expect(within(dialog).getByText("Very strong")).toBeInTheDocument();
    expect(within(dialog).getByText("Strong password ready. Store it somewhere safe.")).toBeInTheDocument();
  });

  it("submits a valid account and closes the modal", async () => {
    const user = userEvent.setup();
    jest.mocked(adminApi.createStaff).mockResolvedValue({
      ...kitchenStaff,
      id: "staff-9",
      name: "New Person",
      email: "new@restora.test",
    });
    renderStaffPage();
    await screen.findByText("Ada Admin");

    const dialog = await openCreateDialog(user);
    await user.type(within(dialog).getByLabelText("Full name"), "New Person");
    await user.type(within(dialog).getByLabelText("Email address"), "new@restora.test");
    await user.selectOptions(within(dialog).getByLabelText("Role"), "admin");
    await user.type(within(dialog).getByLabelText("Password"), "StrongPass123!");
    await user.type(within(dialog).getByLabelText("Confirm password"), "StrongPass123!");

    await user.click(within(dialog).getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(adminApi.createStaff).toHaveBeenCalledWith({
        name: "New Person",
        email: "new@restora.test",
        phone: null,
        role: "admin",
        password: "StrongPass123!",
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Create staff account" })).not.toBeInTheDocument();
    });
  });
});

describe("StaffPage role-based account actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(adminApi.listStaff).mockResolvedValue(staffPage);
  });

  it("locks the role selector when an administrator edits their own account", async () => {
    const user = userEvent.setup();
    renderStaffPage();
    await screen.findByText("Ada Admin");

    await user.click(screen.getByRole("button", { name: "Edit Ada Admin" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit staff account" });

    expect(within(dialog).getByLabelText("Role")).toBeDisabled();
    expect(within(dialog).getByText("You cannot change your own role while signed in.")).toBeInTheDocument();
  });

  it("allows the role selector to change for another staff member", async () => {
    const user = userEvent.setup();
    renderStaffPage();
    await screen.findByText("Ada Admin");

    await user.click(screen.getByRole("button", { name: "Edit Kitchen Kim" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit staff account" });

    expect(within(dialog).getByLabelText("Role")).toBeEnabled();
    expect(within(dialog).getByText("Role changes revoke all active sessions.")).toBeInTheDocument();
  });

  it("confirms before disabling another staff account", async () => {
    const user = userEvent.setup();
    jest.mocked(adminApi.disableStaff).mockResolvedValue({
      ...kitchenStaff,
      disabledAt: "2026-03-01T10:00:00.000Z",
    });
    renderStaffPage();
    await screen.findByText("Ada Admin");

    await user.click(within(rowFor("Kitchen Kim")).getByRole("button", { name: "Disable" }));
    const dialog = await screen.findByRole("dialog", { name: "Disable this staff account?" });
    expect(dialog).toHaveTextContent(
      "Kitchen Kim will be signed out immediately and cannot sign in until re-enabled.",
    );

    await user.click(within(dialog).getByRole("button", { name: "Disable account" }));

    await waitFor(() => {
      expect(adminApi.disableStaff).toHaveBeenCalledWith("staff-2");
    });
  });

  it("confirms before re-enabling a disabled staff account", async () => {
    const user = userEvent.setup();
    jest.mocked(adminApi.enableStaff).mockResolvedValue({ ...disabledStaff, disabledAt: null });
    renderStaffPage();
    await screen.findByText("Retired Rita");

    await user.click(within(rowFor("Retired Rita")).getByRole("button", { name: "Enable" }));
    const dialog = await screen.findByRole("dialog", { name: "Re-enable this staff account?" });

    await user.click(within(dialog).getByRole("button", { name: "Re-enable account" }));

    await waitFor(() => {
      expect(adminApi.enableStaff).toHaveBeenCalledWith("staff-3");
    });
  });
});
