import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext, type AuthContextValue } from "../context/auth-context.ts";
import type { PublicUser } from "../types/auth.ts";

export const adminUser: PublicUser = {
  id: "admin-1",
  accountType: "staff",
  name: "Ada Admin",
  email: "ada@restora.test",
  phone: null,
  role: "admin",
};

export const kitchenUser: PublicUser = {
  id: "staff-2",
  accountType: "staff",
  name: "Kitchen Kim",
  email: "kim@restora.test",
  phone: null,
  role: "kitchen",
};

export const customerUser: PublicUser = {
  id: "customer-1",
  accountType: "customer",
  name: "Carol Customer",
  email: "carol@restora.test",
  phone: null,
  role: "customer",
};

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: 0,
        gcTime: Infinity,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export function makeAuthValue(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    status: "authenticated",
    user: adminUser,
    accessToken: "test-access-token",
    login: async () => adminUser,
    logout: async () => {},
    refresh: async () => true,
    syncCurrentUser: async () => {},
    ...overrides,
  };
}

interface RenderWithProvidersOptions {
  auth?: Partial<AuthContextValue>;
  route?: string;
  queryClient?: QueryClient;
}

export function renderWithProviders(
  ui: ReactElement,
  { auth, route = "/", queryClient }: RenderWithProvidersOptions = {},
) {
  const client = queryClient ?? createTestQueryClient();
  const authValue = makeAuthValue(auth);

  return {
    ...render(
      <QueryClientProvider client={client}>
        <AuthContext.Provider value={authValue}>
          <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>,
    ),
    queryClient: client,
    authValue,
  };
}
