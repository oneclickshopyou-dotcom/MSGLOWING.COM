import { useCallback, useEffect, useRef, useState } from 'react';
import { testConnection } from './lib/firebase';
import {
  fetchActiveProducts,
  fetchStorefrontSettings,
} from './lib/firestoreService';
import {
  DEFAULT_STOREFRONT_SETTINGS,
  Product,
  StorefrontSettings,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Toast, ToastMessage } from './components/Toast';
import { OfflineIndicator } from './components/OfflineIndicator';
import { Storefront } from './components/storefront/Storefront';
import { AdminPortal } from './components/admin/AdminPortal';

function AppContent() {
  const [view, setView] = useState<'store' | 'admin'>(() =>
    window.location.hash === '#admin' ? 'admin' : 'store'
  );
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<StorefrontSettings>(
    DEFAULT_STOREFRONT_SETTINGS
  );
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    setToast({ id: Date.now(), text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  const loadStoreData = useCallback(async () => {
    try {
      const [prods, sf] = await Promise.all([
        fetchActiveProducts(),
        fetchStorefrontSettings(),
      ]);
      setProducts(prods);
      setSettings(sf);
    } catch (error) {
      console.error('Failed to load storefront data:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    testConnection();
    loadStoreData();
  }, [loadStoreData]);

  useEffect(() => {
    function handleHashChange() {
      setView(window.location.hash === '#admin' ? 'admin' : 'store');
    }
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  function openAdmin() {
    window.location.hash = 'admin';
    setView('admin');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function backToStore() {
    window.location.hash = '';
    setView('store');
    loadStoreData();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  return (
    <>
      {view === 'admin' ? (
        <AdminPortal
          onBackToStore={backToStore}
          onStoreDataChanged={loadStoreData}
          onNotify={notify}
        />
      ) : (
        <Storefront
          products={products}
          loading={loading}
          settings={settings}
          onOpenAdmin={openAdmin}
          onNotify={notify}
        />
      )}
      <Toast toast={toast} onDismiss={() => setToast(null)} />
      <OfflineIndicator />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
