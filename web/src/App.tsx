import React, { useEffect, useState } from 'react';
import { Spin } from 'antd';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { apiRequest } from './api/client';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminLayout } from './layouts/AdminLayout';
import { AccountPage } from './pages/AccountPage';
import { AdminSystemPage } from './pages/AdminSystemPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { GuidePage } from './pages/GuidePage';
import { ShopDetailPage } from './pages/ShopDetailPage';
import { ShopsPage } from './pages/ShopsPage';
import { TransactionsPage } from './pages/TransactionsPage';
import type { OverviewAlert, OverviewData } from './types';

function ProtectedShell() {
  const { user, loading } = useAuth();
  const [alerts, setAlerts] = useState<OverviewAlert[]>([]);

  useEffect(() => {
    if (!user) return;
    void apiRequest<OverviewData>('/api/overview')
      .then((res) => setAlerts(res.alerts))
      .catch(() => {});
  }, [user]);

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <AdminLayout alerts={alerts} />;
}

function AdminOnlyRoute({ children }: { children: React.ReactElement }) {
  const { user } = useAuth();
  if (!user || user.role !== 'admin') {
    return <Navigate to="/" replace />;
  }
  return children;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<AuthPage defaultMode="login" />} />
          <Route path="/register" element={<AuthPage defaultMode="register" />} />
          <Route element={<ProtectedShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/shops" element={<ShopsPage />} />
            <Route path="/shops/:id" element={<ShopDetailPage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="/audit-logs" element={<AuditLogsPage />} />
            <Route path="/guide" element={<GuidePage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route
              path="/admin"
              element={
                <AdminOnlyRoute>
                  <AdminSystemPage />
                </AdminOnlyRoute>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
