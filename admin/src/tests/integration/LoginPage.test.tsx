import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client.ts";
import type { AuthContextValue } from "../../context/auth-context.ts";
import { adminUser, kitchenUser, renderWithProviders } from "../test-utils.tsx";
import { LoginPage } from "../../pages/LoginPage.tsx";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

function renderLoginPage(auth: Partial<AuthContextValue> = {}) {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/dashboard" element={<h1>Dashboard home</h1>} />
    </Routes>,
    {
      route: "/login",
      auth: {
        status: "unauthenticated",
        user: null,
        accessToken: null,
        ...auth,
      },
    },
  );
}

async function submitCredentials(user: ReturnType<typeof userEvent.setup>, email: string, password: string) {
  await user.type(screen.getByLabelText("Email address"), email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Sign in to dashboard" }));
}

describe("LoginPage form validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows required-field messages when the empty form is submitted", async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.click(screen.getByRole("button", { name: "Sign in to dashboard" }));

    expect(await screen.findByText("Enter the email address linked to your admin account.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password to continue.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
  });

  it("rejects an email address that does not match the expected format", async () => {
    const user = userEvent.setup();
    renderLoginPage();

    const email = screen.getByLabelText("Email address");
    await user.type(email, "not-an-email");
    await user.tab();

    expect(
      await screen.findByText("Enter a valid email address, for example admin@restora.test."),
    ).toBeInTheDocument();
  });

  it("rejects a password longer than 72 UTF-8 bytes", async () => {
    const user = userEvent.setup();
    renderLoginPage();

    const password = screen.getByLabelText("Password");
    await user.type(password, "a".repeat(73));
    await user.tab();

    expect(await screen.findByText("Password must be 72 UTF-8 bytes or fewer.")).toBeInTheDocument();
  });

  it("does not call the login handler while the form is invalid", async () => {
    const user = userEvent.setup();
    const login = vi.fn();
    renderLoginPage({ login });

    await user.click(screen.getByRole("button", { name: "Sign in to dashboard" }));

    expect(login).not.toHaveBeenCalled();
  });
});

describe("LoginPage user interactions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("toggles password visibility without losing the typed value", async () => {
    const user = userEvent.setup();
    renderLoginPage();

    const password = screen.getByLabelText("Password");
    await user.type(password, "CorrectHorse1");
    expect(password).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Show password" }));

    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Password")).toHaveValue("CorrectHorse1");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows a Caps Lock hint while the password field has focus", async () => {
    renderLoginPage();
    const password = screen.getByLabelText("Password");

    const event = new KeyboardEvent("keydown", { key: "A", bubbles: true });
    Object.defineProperty(event, "getModifierState", { value: () => true });
    fireEvent(password, event);

    expect(await screen.findByText("Caps Lock is on.")).toBeInTheDocument();
  });

  it("submits trimmed credentials and navigates to the dashboard", async () => {
    const user = userEvent.setup();
    const login = vi.fn().mockResolvedValue(adminUser);
    renderLoginPage({ login });

    await submitCredentials(user, "  ada@restora.test  ", "CorrectHorse1");

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith("ada@restora.test", "CorrectHorse1");
    });
    expect(await screen.findByRole("heading", { name: "Dashboard home" })).toBeInTheDocument();
  });

  it("disables the submit button while the session is being restored", () => {
    renderLoginPage({ status: "loading", user: null, accessToken: null });

    expect(screen.getByRole("button", { name: "Sign in to dashboard" })).toBeDisabled();
  });
});

describe("LoginPage server responses and role states", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows an invalid-credentials alert and allows it to be dismissed", async () => {
    const user = userEvent.setup();
    const login = vi.fn().mockRejectedValue(new ApiError(401, "INVALID_CREDENTIALS"));
    renderLoginPage({ login });

    await submitCredentials(user, "ada@restora.test", "WrongPassword1");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Sign-in unsuccessful");
    expect(alert).toHaveTextContent("The email or password does not match an active administrator account.");

    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("explains that a non-admin account cannot use the admin console", async () => {
    const user = userEvent.setup();
    const login = vi.fn().mockRejectedValue(new ApiError(403, "FORBIDDEN"));
    renderLoginPage({ login });

    await submitCredentials(user, "kim@restora.test", "CorrectHorse1");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This account is not authorised to use the admin console.",
    );
  });

  it("shows a connection message for unexpected errors", async () => {
    const user = userEvent.setup();
    const login = vi.fn().mockRejectedValue(new Error("network down"));
    renderLoginPage({ login });

    await submitCredentials(user, "ada@restora.test", "CorrectHorse1");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not reach the Restora server. Check that the API is running and try again.",
    );
  });

  it("redirects an authenticated administrator straight to the dashboard", () => {
    renderLoginPage({ status: "authenticated", user: adminUser, accessToken: "token" });

    expect(screen.getByRole("heading", { name: "Dashboard home" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Welcome back" })).not.toBeInTheDocument();
  });

  it("keeps a signed-in kitchen account on the login screen instead of the admin console", () => {
    renderLoginPage({ status: "authenticated", user: kitchenUser, accessToken: "token" });

    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Dashboard home" })).not.toBeInTheDocument();
  });
});
