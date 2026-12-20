import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminPage } from './pages/AdminPage';
import { AssistantPage } from './pages/AssistantPage';
import { DashboardPage } from './pages/DashboardPage';
import { DealIntelligencePage } from './pages/DealIntelligencePage';
import { DocumentsPage } from './pages/DocumentsPage';
import { ExpertsPage } from './pages/ExpertsPage';
import { GapAnalysisPage } from './pages/GapAnalysisPage';
import { LandingPage } from './pages/LandingPage';
import { LegalPage } from './pages/LegalPage';
import { LoginPage } from './pages/LoginPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { QuestionnairePage } from './pages/QuestionnairePage';
import { ReadinessScorePage } from './pages/ReadinessScorePage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { RegisterPage } from './pages/RegisterPage';

const ProtectedRoute: React.FC<{
  children: React.ReactNode;
  requireCompany?: boolean;
  allowAdmin?: boolean;
}> = ({ children, requireCompany = true, allowAdmin = false }) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F6F1] text-sm text-[#5B6355]">
        Loading ClariDue workspace...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'admin') {
    return allowAdmin ? <>{children}</> : <Navigate to="/admin" replace />;
  }
  if (requireCompany && !user.company_id) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
};

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user || user.role !== 'admin') return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
};

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/privacy" element={<LegalPage kind="privacy" />} />
          <Route path="/terms" element={<LegalPage kind="terms" />} />
          <Route path="/ai-disclaimer" element={<LegalPage kind="disclaimer" />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/onboarding"
            element={
              <ProtectedRoute requireCompany={false}>
                <OnboardingPage />
              </ProtectedRoute>
            }
          />

          <Route
            element={
              <ProtectedRoute allowAdmin={true}>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute allowAdmin={false}>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/questionnaire"
              element={
                <ProtectedRoute allowAdmin={false}>
                  <QuestionnairePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/documents"
              element={
                <ProtectedRoute allowAdmin={false}>
                  <DocumentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/gaps"
              element={
                <ProtectedRoute allowAdmin={false}>
                  <GapAnalysisPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/score"
              element={
                <ProtectedRoute allowAdmin={false}>
                  <ReadinessScorePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/recommendations"
              element={
                <ProtectedRoute allowAdmin={false}>
                  <RecommendationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/deal-hub"
              element={
                <ProtectedRoute allowAdmin={false}>
                  <DealIntelligencePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/experts"
              element={
                <ProtectedRoute allowAdmin={false}>
                  <ExpertsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/assistant"
              element={
                <ProtectedRoute allowAdmin={false}>
                  <AssistantPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminPage />
                </AdminRoute>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
