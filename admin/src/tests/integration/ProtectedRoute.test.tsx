import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { type AuthContextValue, AuthContext } from "../../context/auth-context.ts";
import { adminUser, customerUser, kitchenUser, makeAuthValue } from "../test-utils.tsx";
import { ProtectedRoute } from "../../routes/ProtectedRoute.tsx";

function LoginProbe() {
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  return <p>Login screen{from ? ` from ${from}` : ""}</p>;
}

function renderProtectedRoute(overrides: Partial<AuthContextValue>) {
  render(
    <AuthContext.Provider value={makeAuthValue(overrides)}>
      <MemoryRouter initialEntries={["/staff"]}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/staff" element={<p>Staff area</p>} />
          </Route>
          <Route path="/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("ProtectedRoute", () => {
  it("shows a session-restoration state while authentication is loading", () => {
    renderProtectedRoute({ status: "loading", user: null, accessToken: null });

    expect(screen.getByText("Restoring your session")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Verifying session" })).toBeInTheDocument();
    expect(screen.queryByText("Staff area")).not.toBeInTheDocument();
  });

  it("redirects unauthenticated visitors to the login screen and remembers the target", () => {
    renderProtectedRoute({ status: "unauthenticated", user: null, accessToken: null });

    expect(screen.getByText("Login screen from /staff")).toBeInTheDocument();
    expect(screen.queryByText("Staff area")).not.toBeInTheDocument();
  });

  it("redirects a signed-in kitchen account away from the admin console", () => {
    renderProtectedRoute({ status: "authenticated", user: kitchenUser, accessToken: "token" });

    expect(screen.getByText("Login screen from /staff")).toBeInTheDocument();
    expect(screen.queryByText("Staff area")).not.toBeInTheDocument();
  });

  it("redirects a signed-in customer account away from the admin console", () => {
    renderProtectedRoute({ status: "authenticated", user: customerUser, accessToken: "token" });

    expect(screen.getByText("Login screen from /staff")).toBeInTheDocument();
    expect(screen.queryByText("Staff area")).not.toBeInTheDocument();
  });

  it("redirects when the status is authenticated but no user record is present", () => {
    renderProtectedRoute({ status: "authenticated", user: null, accessToken: "token" });

    expect(screen.getByText("Login screen from /staff")).toBeInTheDocument();
  });

  it("renders the protected page for an authenticated administrator", () => {
    renderProtectedRoute({ status: "authenticated", user: adminUser, accessToken: "token" });

    expect(screen.getByText("Staff area")).toBeInTheDocument();
    expect(screen.queryByText(/Login screen/)).not.toBeInTheDocument();
  });
});
