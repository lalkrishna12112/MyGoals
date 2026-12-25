import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./app/App";
import "./ui/theme.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { registerSW } from "virtual:pwa-register";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
    mutations: { retry: 1 },
  },
});

let updateSW: (reloadPage?: boolean) => Promise<void>;
updateSW = registerSW({
  immediate: false,
  onNeedRefresh() {
    if (
      window.confirm(
        "A new app version is ready. Update now? Unsynchronized local changes will remain in IndexedDB.",
      )
    )
      void updateSW(true);
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </BrowserRouter>
  </StrictMode>,
);
