import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AssistantPage } from './pages/AssistantPage';
import { DashboardPage } from './pages/DashboardPage';
import { DealIntelligencePage } from './pages/DealIntelligencePage';
import { DocumentsPage } from './pages/DocumentsPage';
import { ExpertsPage } from './pages/ExpertsPage';
import { GapAnalysisPage } from './pages/GapAnalysisPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { QuestionnairePage } from './pages/QuestionnairePage';
import { ReadinessScorePage } from './pages/ReadinessScorePage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { RegisterPage } from './pages/RegisterPage';

const ProtectedRoute: React.FC<{ children: React.ReactNode; requireCompany?: boolean }> = ({
  children,
  requireCompany = true,
}) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F6F1] text-sm text-[#5B6355]">
        Loading FRACSNET workspace...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (requireCompany && !user.company_id) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
};

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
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
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/questionnaire" element={<QuestionnairePage />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/gaps" element={<GapAnalysisPage />} />
            <Route path="/score" element={<ReadinessScorePage />} />
            <Route path="/recommendations" element={<RecommendationsPage />} />
            <Route path="/deal-hub" element={<DealIntelligencePage />} />
            <Route path="/experts" element={<ExpertsPage />} />
            <Route path="/assistant" element={<AssistantPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
