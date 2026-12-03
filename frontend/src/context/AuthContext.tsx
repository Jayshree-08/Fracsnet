import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { DashboardData, User } from '../types';

interface AuthContextValue {
  user: User | null;
  dashboard: DashboardData | null;
  loading: boolean;
  setTokenAndUser: (token: string, user: User) => void;
  refreshUser: () => Promise<void>;
  refreshDashboard: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshDashboard = useCallback(async () => {
    try {
      const data = await api.getDashboard();
      setDashboard(data);
    } catch {
      setDashboard(null);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('fracsnet_token');
    if (!token) {
      setUser(null);
      setDashboard(null);
      setLoading(false);
      return;
    }
    try {
      const u = await api.me();
      setUser(u);
      if (u.company_id) {
        await refreshDashboard();
      }
    } catch {
      localStorage.removeItem('fracsnet_token');
      setUser(null);
      setDashboard(null);
    } finally {
      setLoading(false);
    }
  }, [refreshDashboard]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const setTokenAndUser = (token: string, u: User) => {
    localStorage.setItem('fracsnet_token', token);
    setUser(u);
  };

  const logout = () => {
    localStorage.removeItem('fracsnet_token');
    setUser(null);
    setDashboard(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, dashboard, loading, setTokenAndUser, refreshUser, refreshDashboard, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
