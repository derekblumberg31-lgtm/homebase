import { lazy, Suspense, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { recallScroll, rememberScroll } from './scrollMemory';
import { CloudProvider } from '../cloud/CloudProvider';
import { cloudConfig } from '../cloud/config';
import { SignInLanding } from '../cloud/SignInLanding';
import { DataProvider, useData } from '../data/DataProvider';
import { SessionProvider, useSession } from '../session/session';
import { Skeleton } from '../ui/layout';
import { ToastProvider } from '../ui/overlays';
import { entryCount } from '../lib/dataSafety';
import { requestPersistentStorage } from '../lib/storage';
import { AppShell } from './AppShell';
import { AppErrorBoundary } from './CrashScreen';
import { useReminders } from './reminders';
import { useApplyTheme } from './theme';
import { HomePage } from '../features/home/HomePage';
import { HomeActivityPage, HomeComingUpPage, HomeHealthPage, HomeSeasonPage } from '../features/home/HomeDetailPages';
import { PropertyPage } from '../features/property/PropertyPage';
import { PropertyDetailsPage } from '../features/property/PropertyDetailsPage';
import { SafetyPage } from '../features/safety/SafetyPage';
import { BuyPage } from '../features/buy/BuyPage';
import { ReportPage } from '../features/report/ReportPage';
import { RoomPage } from '../features/property/RoomPage';
import { InventoryPage } from '../features/property/InventoryPage';
import { ItemPage } from '../features/property/ItemPage';
import { SystemPage, SystemsPage } from '../features/property/SystemsPage';
import { KeysPage } from '../features/property/keys/KeysPage';
import { KeyPage } from '../features/property/keys/KeyPage';
import { TasksPage } from '../features/tasks/TasksPage';
import { TaskDetailPage } from '../features/tasks/TaskDetailPage';
import { AssistantPage } from '../features/assistant/AssistantPage';
import { RecordsPage } from '../features/records/RecordsPage';
import { RecordPage } from '../features/records/RecordPage';
import { ServiceHistoryPage } from '../features/records/ServiceHistoryPage';
import { CalendarGuidePage } from '../features/settings/CalendarGuidePage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { Onboarding } from '../features/onboarding/Onboarding';

// The key engine and its 20 MB of vision libraries load only when someone identifies a key.
const IdentifyKeyPage = lazy(() => import('../features/property/keys/IdentifyKeyPage'));

function Loading() {
  return (
    <div className="page">
      <div className="section">
        <Skeleton rows={4} label="Opening Homebase" />
      </div>
    </div>
  );
}

function StorageError({ message }: { message: string }) {
  return (
    <div className="onboarding">
      <div className="onboarding-card">
        <h1>Homebase can’t open its storage</h1>
        <p className="lead">{message}</p>
        <p className="lead">Open Homebase in a regular browser window, or check that site data isn’t blocked, then reload.</p>
        <div className="button-stack">
          <button type="button" className="button is-primary is-block" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
      </div>
    </div>
  );
}

/** Sends people to onboarding until a household exists, and away from it afterwards. */
function Gate({ children }: { children: ReactNode }) {
  const session = useSession();
  const { pathname } = useLocation();
  if (!session.ready && pathname !== '/welcome') return <Navigate to="/welcome" replace />;
  if (session.ready && pathname === '/welcome') return <Navigate to="/home" replace />;
  return <>{children}</>;
}

/** A new screen opens at the top; Back (or Forward) returns to where that screen was scrolled to. */
function ScrollToTop() {
  const { pathname, key } = useLocation();
  const navigationType = useNavigationType();
  const current = useRef(key);
  useLayoutEffect(() => {
    current.current = key;
    window.scrollTo(0, navigationType === 'POP' ? recallScroll(key) : 0);
    // Only a new screen moves the scroll; a ?query change (a sheet opening) leaves it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  useEffect(() => {
    const save = () => rememberScroll(current.current, window.scrollY);
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, []);
  return null;
}

function Effects() {
  const data = useData();
  const { settings } = data;
  const { ready } = useSession();
  useApplyTheme(settings.theme);
  useReminders();
  // Ask once per launch, and only after the user has saved something worth keeping.
  const asked = useRef(false);
  const hasEntries = entryCount(data) > 0;
  useEffect(() => {
    if (ready && hasEntries && !asked.current) {
      asked.current = true;
      void requestPersistentStorage();
    }
  }, [ready, hasEntries]);
  return null;
}

/** Cloud sync exists only in a build that has a Supabase project; otherwise nothing of it is mounted. */
function MaybeCloud({ children }: { children: ReactNode }) {
  return cloudConfig() ? <CloudProvider>{children}</CloudProvider> : <>{children}</>;
}

export function App() {
  return (
    <AppErrorBoundary>
      <DataProvider fallback={<Loading />} errorView={(message) => <StorageError message={message} />}>
        <ToastProvider>
          <MaybeCloud>
            <SessionProvider>
              <Effects />
              <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
                <ScrollToTop />
                <SignInLanding />
                <Gate>
                  <Routes>
                    <Route path="/welcome" element={<Onboarding />} />
                    <Route element={<AppShell />}>
                      <Route path="/" element={<Navigate to="/home" replace />} />
                      <Route path="/home" element={<HomePage />} />
                      <Route path="/home/health" element={<HomeHealthPage />} />
                      <Route path="/home/season" element={<HomeSeasonPage />} />
                      <Route path="/home/coming-up" element={<HomeComingUpPage />} />
                      <Route path="/home/activity" element={<HomeActivityPage />} />
                      <Route path="/property" element={<PropertyPage />} />
                      <Route path="/property/details" element={<PropertyDetailsPage />} />
                      <Route path="/property/safety" element={<SafetyPage />} />
                      <Route path="/property/buy" element={<BuyPage />} />
                      <Route path="/property/report" element={<ReportPage />} />
                      <Route path="/property/rooms/:roomId" element={<RoomPage />} />
                      <Route path="/property/systems" element={<SystemsPage />} />
                      <Route path="/property/systems/:systemId" element={<SystemPage />} />
                      <Route path="/property/inventory" element={<InventoryPage />} />
                      <Route path="/property/items/:itemId" element={<ItemPage />} />
                      <Route path="/property/keys" element={<KeysPage />} />
                      <Route path="/property/keys/:keyId" element={<KeyPage />} />
                      <Route
                        path="/property/identify-key"
                        element={
                          <Suspense fallback={<Loading />}>
                            <IdentifyKeyPage />
                          </Suspense>
                        }
                      />
                      <Route path="/tasks" element={<TasksPage />} />
                      <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
                      <Route path="/assistant" element={<AssistantPage />} />
                      <Route path="/records" element={<RecordsPage />} />
                      <Route path="/records/service-history" element={<ServiceHistoryPage />} />
                      <Route path="/records/:recordId" element={<RecordPage />} />
                      <Route path="/settings" element={<SettingsPage />} />
                      <Route path="/settings/calendar" element={<CalendarGuidePage />} />
                      <Route path="*" element={<Navigate to="/home" replace />} />
                    </Route>
                  </Routes>
                </Gate>
              </BrowserRouter>
            </SessionProvider>
          </MaybeCloud>
        </ToastProvider>
      </DataProvider>
    </AppErrorBoundary>
  );
}
