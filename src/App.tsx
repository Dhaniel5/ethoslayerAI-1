import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Analyze from "./pages/Analyze";
import Values from "./pages/Values";
import Watchlist from "./pages/Watchlist";
import ArbiterConsole from "./pages/ArbiterConsole";
import Methodology from "./pages/Methodology";
import Settlement from "./pages/Settlement";
import EscrowDetail from "./pages/EscrowDetail";
import TransactionHistory from "./pages/TransactionHistory";
import NotFound from "./pages/NotFound";
import Auth from "./pages/Auth";
import ResetPassword from "./pages/ResetPassword";
import Admin from "./pages/Admin";
import Profile from "./pages/Profile";
import PublicEscrowView from "./pages/PublicEscrowView";
import Disputes from "./pages/Disputes";
import DisputeDetail from "./pages/DisputeDetail";
import Notifications from "./pages/Notifications";
import WalletConnect from "./pages/WalletConnect";
import CreateEscrowFlow from "./pages/mobile/CreateEscrowFlow";
import AnalysisHistory from "./pages/AnalysisHistory";
import ProtectedRoute from "./components/ProtectedRoute";
import MobileTabBar from "./components/MobileTabBar";
import NativeBootstrap from "./components/NativeBootstrap";
import SolanaWalletProvider from "./providers/SolanaWalletProvider";
import { lazy, Suspense } from "react";
import { INAPP_WALLET_ENABLED } from "@/lib/solanaConfig";

const queryClient = new QueryClient();

// Privy is large, so it is only downloaded when the in-app wallet feature is switched on.
const InAppWalletHost = INAPP_WALLET_ENABLED ? lazy(() => import("./providers/InAppWalletHost")) : null;

const App = () => (
  <QueryClientProvider client={queryClient}>
    <SolanaWalletProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <NativeBootstrap />
          {InAppWalletHost && (
            <Suspense fallback={null}>
              <InAppWalletHost />
            </Suspense>
          )}
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/analyze" element={<ProtectedRoute><Analyze /></ProtectedRoute>} />
            <Route path="/analyze/history" element={<ProtectedRoute><AnalysisHistory /></ProtectedRoute>} />
            <Route path="/values" element={<ProtectedRoute><Values /></ProtectedRoute>} />
            <Route path="/watchlist" element={<ProtectedRoute><Watchlist /></ProtectedRoute>} />
            <Route path="/arbiter" element={<ArbiterConsole />} />
            <Route path="/methodology" element={<ProtectedRoute><Methodology /></ProtectedRoute>} />
            <Route path="/settlement" element={<ProtectedRoute><Settlement /></ProtectedRoute>} />
            <Route path="/settlement/new" element={<ProtectedRoute><CreateEscrowFlow /></ProtectedRoute>} />
            <Route path="/settlement/history" element={<ProtectedRoute><TransactionHistory /></ProtectedRoute>} />
            <Route path="/settlement/:id" element={<ProtectedRoute><EscrowDetail /></ProtectedRoute>} />
            <Route path="/disputes" element={<ProtectedRoute><Disputes /></ProtectedRoute>} />
            <Route path="/disputes/:id" element={<ProtectedRoute><DisputeDetail /></ProtectedRoute>} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/escrow/:id" element={<PublicEscrowView />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/admin" element={<ProtectedRoute><Admin /></ProtectedRoute>} />
            <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
            <Route path="/profile/edit" element={<ProtectedRoute><Profile forceForm /></ProtectedRoute>} />
            <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
            <Route path="/wallet" element={<ProtectedRoute><WalletConnect /></ProtectedRoute>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          <MobileTabBar />
        </BrowserRouter>
      </TooltipProvider>
    </SolanaWalletProvider>
  </QueryClientProvider>
);

export default App;
