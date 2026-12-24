import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "@fontsource-variable/anek-latin";
import "@fontsource-variable/anek-devanagari";
import "@fontsource-variable/anek-telugu";
import "@fontsource-variable/baloo-2";
import { ApiError } from "./api/client.ts";
import { App } from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { AuthProvider, ME_KEY } from "./state/auth.tsx";
import { CartProvider } from "./state/cart.tsx";
import { ConfigProvider } from "./state/config.tsx";
import { rememberFriendCode } from "./lib/friendCode.ts";
import { loadSession } from "./lib/session.ts";
import { ToastProvider } from "./state/toast.tsx";
import "./styles/index.css";

// If the session ends (expired or disabled), show the signed-out screens.
const onError = (error: unknown) => {
  if (error instanceof ApiError && error.code === "unauthorized")
    client.setQueryData(ME_KEY, { user: null });
};

const client: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      // "Not found" and "not allowed" will not fix themselves by retrying.
      retry: (count, error) =>
        !(
          error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500
        ) && count < 2,
    },
  },
});

rememberFriendCode();

// The phone apps read their saved login first.
void loadSession().then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ErrorBoundary>
        <QueryClientProvider client={client}>
          <ToastProvider>
            <ConfigProvider>
              <AuthProvider>
                <CartProvider>
                  <BrowserRouter>
                    <App />
                  </BrowserRouter>
                </CartProvider>
              </AuthProvider>
            </ConfigProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </StrictMode>,
  ),
);
