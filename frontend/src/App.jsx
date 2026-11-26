import { Suspense } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './features/auth/AuthProvider.jsx';
import { CartProvider } from './features/cart/CartProvider.jsx';
import AppRoutes from './app/routes.jsx';
import RouteErrorBoundary from './components/RouteErrorBoundary.jsx';
import RouteMetadata from './components/RouteMetadata.jsx';

export default function App() {
  return <AuthProvider>
    <CartProvider>
      <BrowserRouter>
        <RouteMetadata />
        <RouteErrorBoundary><Suspense fallback={<div role="status" className="p-12 text-center text-slate-500">Đang tải trang...</div>}>
          <AppRoutes />
        </Suspense></RouteErrorBoundary>
      </BrowserRouter>
    </CartProvider>
  </AuthProvider>;
}
