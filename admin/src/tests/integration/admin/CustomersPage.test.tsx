import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as adminApi from "../../../api/admin.ts";
import type { CustomerAccount } from "../../../types/admin.ts";
import { renderWithProviders } from "../../test-utils.tsx";
import { CustomersPage } from "../../../pages/CustomersPage.tsx";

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

const activeCustomer: CustomerAccount = {
  id: "customer-1",
  name: "Carol Customer",
  email: "carol@restora.test",
  phone: "+94 71 555 0100",
  noShowCount: 2,
  disabledAt: null,
  createdAt: "2026-01-05T10:00:00.000Z",
  updatedAt: "2026-01-05T10:00:00.000Z",
};

const disabledCustomer: CustomerAccount = {
  id: "customer-2",
  name: "Dormant Dan",
  email: "dan@restora.test",
  phone: null,
  noShowCount: 0,
  disabledAt: "2026-02-10T10:00:00.000Z",
  createdAt: "2026-01-06T10:00:00.000Z",
  updatedAt: "2026-02-10T10:00:00.000Z",
};

const customersPage = {
  customers: [activeCustomer, disabledCustomer],
  pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
};

function renderCustomersPage() {
  return renderWithProviders(<CustomersPage />, { route: "/customers" });
}

function rowFor(name: string): HTMLElement {
  const row = screen.getByText(name).closest("tr");
  if (!row) throw new Error(`Could not find a table row for ${name}`);
  return row;
}

async function openEditDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Edit Carol Customer" }));
  const dialog = await screen.findByRole("dialog", { name: "Edit customer account" });
  await waitFor(() => expect(dialog).toHaveFocus());
  return dialog;
}

describe("CustomersPage directory states", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(adminApi.listCustomers).mockResolvedValue(customersPage);
  });

  it("renders customer no-show counts and account statuses", async () => {
    renderCustomersPage();

    expect(await screen.findByText("Carol Customer")).toBeInTheDocument();
    expect(within(rowFor("Carol Customer")).getByText("2")).toBeInTheDocument();
    expect(within(rowFor("Carol Customer")).getByText("Active")).toBeInTheDocument();
    expect(within(rowFor("Carol Customer")).getByText("+94 71 555 0100")).toBeInTheDocument();

    expect(within(rowFor("Dormant Dan")).getByText("0")).toBeInTheDocument();
    expect(within(rowFor("Dormant Dan")).getByText("Disabled")).toBeInTheDocument();
    expect(within(rowFor("Dormant Dan")).getByText("Not provided")).toBeInTheDocument();
  });

  it("offers Enable for a disabled customer and Disable for an active customer", async () => {
    renderCustomersPage();
    await screen.findByText("Carol Customer");

    expect(within(rowFor("Carol Customer")).getByRole("button", { name: "Disable" })).toBeInTheDocument();
    expect(within(rowFor("Dormant Dan")).getByRole("button", { name: "Enable" })).toBeInTheDocument();
  });

  it("filters customers by account status", async () => {
    const user = userEvent.setup();
    renderCustomersPage();
    await screen.findByText("Carol Customer");

    await user.selectOptions(screen.getByLabelText("Status"), "disabled");

    await waitFor(() => {
      expect(adminApi.listCustomers).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: "disabled", page: 1 }),
      );
    });
  });
});

describe("CustomersPage edit form validation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(adminApi.listCustomers).mockResolvedValue(customersPage);
  });

  it("rejects a negative no-show count", async () => {
    const user = userEvent.setup();
    renderCustomersPage();
    await screen.findByText("Carol Customer");
    const dialog = await openEditDialog(user);

    const noShowCount = within(dialog).getByLabelText("No-show count");
    await user.clear(noShowCount);
    await user.type(noShowCount, "-1");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(await within(dialog).findByText("No-show count cannot be negative.")).toBeInTheDocument();
    expect(adminApi.updateCustomer).not.toHaveBeenCalled();
  });

  it("rejects mismatched replacement passwords", async () => {
    const user = userEvent.setup();
    renderCustomersPage();
    await screen.findByText("Carol Customer");
    const dialog = await openEditDialog(user);

    await user.type(within(dialog).getByLabelText("New password"), "StrongPass123");
    await user.type(within(dialog).getByLabelText("Confirm new password"), "StrongPass124");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(await within(dialog).findByText("Passwords do not match.")).toBeInTheDocument();
    expect(adminApi.updateCustomer).not.toHaveBeenCalled();
  });

  it("rejects a weak replacement password", async () => {
    const user = userEvent.setup();
    renderCustomersPage();
    await screen.findByText("Carol Customer");
    const dialog = await openEditDialog(user);

    await user.type(within(dialog).getByLabelText("New password"), "weak");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(
      await within(dialog).findByText(
        "New password must be 12+ characters with upper and lower case letters and a number (max 72 bytes).",
      ),
    ).toBeInTheDocument();
    expect(adminApi.updateCustomer).not.toHaveBeenCalled();
  });

  it("toggles the visibility of both replacement password fields", async () => {
    const user = userEvent.setup();
    renderCustomersPage();
    await screen.findByText("Carol Customer");
    const dialog = await openEditDialog(user);

    expect(within(dialog).getByLabelText("New password")).toHaveAttribute("type", "password");
    await user.click(within(dialog).getByRole("button", { name: "Show" }));

    expect(within(dialog).getByLabelText("New password")).toHaveAttribute("type", "text");
    expect(within(dialog).getByRole("button", { name: "Hide" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("CustomersPage account actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(adminApi.listCustomers).mockResolvedValue(customersPage);
  });

  it("saves an edited customer profile with a numeric no-show count", async () => {
    const user = userEvent.setup();
    jest.mocked(adminApi.updateCustomer).mockResolvedValue({ ...activeCustomer, noShowCount: 0 });
    renderCustomersPage();
    await screen.findByText("Carol Customer");
    const dialog = await openEditDialog(user);

    const noShowCount = within(dialog).getByLabelText("No-show count");
    await user.clear(noShowCount);
    await user.type(noShowCount, "0");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(adminApi.updateCustomer).toHaveBeenCalledWith(
        "customer-1",
        expect.objectContaining({
          name: "Carol Customer",
          email: "carol@restora.test",
          phone: "+94 71 555 0100",
          noShowCount: 0,
        }),
      );
    });
  });

  it("confirms before disabling an active customer", async () => {
    const user = userEvent.setup();
    jest.mocked(adminApi.disableCustomer).mockResolvedValue({
      ...activeCustomer,
      disabledAt: "2026-03-01T10:00:00.000Z",
    });
    renderCustomersPage();
    await screen.findByText("Carol Customer");

    await user.click(within(rowFor("Carol Customer")).getByRole("button", { name: "Disable" }));
    const dialog = await screen.findByRole("dialog", { name: "Disable this customer account?" });
    expect(dialog).toHaveTextContent(
      "Carol Customer will be signed out immediately and cannot sign in until re-enabled.",
    );

    await user.click(within(dialog).getByRole("button", { name: "Disable account" }));

    await waitFor(() => {
      expect(adminApi.disableCustomer).toHaveBeenCalledWith("customer-1");
    });
  });

  it("confirms before re-enabling a disabled customer", async () => {
    const user = userEvent.setup();
    jest.mocked(adminApi.enableCustomer).mockResolvedValue({ ...disabledCustomer, disabledAt: null });
    renderCustomersPage();
    await screen.findByText("Dormant Dan");

    await user.click(within(rowFor("Dormant Dan")).getByRole("button", { name: "Enable" }));
    const dialog = await screen.findByRole("dialog", { name: "Re-enable this customer account?" });

    await user.click(within(dialog).getByRole("button", { name: "Re-enable account" }));

    await waitFor(() => {
      expect(adminApi.enableCustomer).toHaveBeenCalledWith("customer-2");
    });
  });
});
