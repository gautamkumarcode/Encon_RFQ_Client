'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ProtectedRoute } from '../auth/ProtectedRoute';
import { GlobalSearchProvider } from '../global-search/GlobalSearchProvider';
import SearchPalette from '../global-search/SearchPalette';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';
import { useAuth } from '@/context/AuthContext';
import { NAV_ITEMS, isNavItemVisible } from '@/config/navigation';

function DashboardRouteGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, hasPermission } = useAuth();

  const isAuthorized = useMemo(() => {
    if (!user || !pathname) return true;
    const userRole = (user.role || '').toUpperCase();
    if (pathname === '/applications' || pathname.startsWith('/applications/')) {
      return userRole === 'ADMIN' || hasPermission('APP_MGMT', 'READ');
    }
    const matched = NAV_ITEMS.filter((item) => item.path !== '/').find(
      (item) => pathname === item.path || pathname.startsWith(`${item.path}/`)
    );
    if (!matched) return true;
    return isNavItemVisible(matched, { userRole, hasPermission });
  }, [user, pathname, hasPermission]);

  useEffect(() => {
    if (user && !isAuthorized) {
      router.replace('/');
    }
  }, [user, isAuthorized, router]);

  if (user && !isAuthorized) {
    return (
      <div className="flex items-center justify-center h-full text-xs text-slate-400">
        Access denied. Redirecting...
      </div>
    );
  }

  return <>{children}</>;
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  return (
    <ProtectedRoute>
      <GlobalSearchProvider>
        <div className="h-screen bg-obsidian-900 flex flex-col overflow-hidden">
          <Navbar onToggleMobileSidebar={() => setMobileSidebarOpen((prev) => !prev)} />
          <div className="flex flex-1 overflow-hidden relative">
            <Sidebar
              mobileOpen={mobileSidebarOpen}
              onMobileClose={() => setMobileSidebarOpen(false)}
            />
            <main className="flex-1 p-3 md:p-4 overflow-y-auto h-full min-w-0">
              <DashboardRouteGuard>{children}</DashboardRouteGuard>
            </main>
          </div>
          <SearchPalette />
        </div>
      </GlobalSearchProvider>
    </ProtectedRoute>
  );
}
