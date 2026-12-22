import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Landing } from './pages/Landing';
import { AuthPages } from './pages/AuthPages';
import { Dashboard } from './pages/Dashboard';
import { MedicationsPage } from './pages/MedicationsPage';
import { RefillPage } from './pages/RefillPage';
import { RemindersPage } from './pages/RemindersPage';
import { ConsultationsPage } from './pages/ConsultationsPage';
import { ProvidersPage } from './pages/ProvidersPage';
import { ProfilePage } from './pages/ProfilePage';
import { CaregiverMgmtPage } from './pages/CaregiverMgmtPage';
import { CaregiverDashboardPage } from './pages/CaregiverDashboardPage';
import { InfoPage, LimitationsPage, PrivacyPage, SafetyPage } from './pages/InfoPages';
import { NotFound } from './pages/NotFound';
import { useAuth } from './hooks/useAuth';
import { Spinner } from './components/ui';
import { Layout } from './components/Layout';
import { DoctorDashboard } from './pages/DoctorDashboard';
import { PatientPrescriptions } from './pages/PatientPrescriptions';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Signing in" />
      </div>
    );
  }

  if (!session) return <Navigate to="/auth" state={{ from: location }} replace />;

  return <>{children}</>;
}

export default function App() {
  const { session, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Loading Aarogya Mitra" />
      </div>
    );
  }

  return (
    <Routes>
      <Route
        path="/"
        element={session ? <Navigate to={session.user.role === 'doctor' ? '/doctor' : session.user.role === 'caregiver' ? '/caregiver' : '/app'} replace /> : <Landing />}
      />
      <Route
        path="/auth/*"
        element={<AuthPages />}
      />
      <Route path="/signin" element={<AuthPages />} />
      <Route path="/signup" element={<AuthPages />} />
      <Route path="/forgot-password" element={<AuthPages />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/safety" element={<SafetyPage />} />
      <Route path="/limitations" element={<LimitationsPage />} />
      <Route
        path="/app/*"
        element={
          <ProtectedRoute>
            <Layout mode={session?.user.role === 'doctor' ? 'doctor' : session?.user.role === 'caregiver' ? 'caregiver' : 'app'}>
              <Routes>
                <Route
                  path="/"
                  element={
                    session?.user.role === 'doctor'
                      ? <Navigate to="/doctor" replace />
                      : session?.user.role === 'caregiver'
                        ? <Navigate to="/caregiver" replace />
                        : <Dashboard />
                  }
                />
                <Route path="prescriptions" element={<PatientPrescriptions />} />
                <Route path="medications" element={<MedicationsPage />} />
                <Route path="refills" element={<RefillPage />} />
                <Route path="reminders" element={<RemindersPage />} />
                <Route path="consultations" element={<ConsultationsPage />} />
                <Route path="providers" element={<ProvidersPage />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="caregivers" element={<CaregiverMgmtPage />} />
                <Route path="caregiver-dashboard" element={<CaregiverDashboardPage />} />
                <Route path="info/*" element={<InfoPage />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route path="/caregiver/*" element={<ProtectedRoute>{session?.user.role === 'caregiver' ? <Layout mode="caregiver"><CaregiverDashboardPage /></Layout> : <Navigate to="/app" replace />}</ProtectedRoute>} />
      <Route path="/doctor/*" element={<ProtectedRoute>{session?.user.role === 'doctor' ? <Layout mode="doctor"><DoctorDashboard /></Layout> : <Navigate to="/app" replace />}</ProtectedRoute>} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
