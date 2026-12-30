import { Suspense, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType, useParams } from 'react-router-dom';
import { recallScroll, rememberScroll } from './scrollMemory';
import { CloudProvider } from '../cloud/CloudProvider';
import { cloudConfig } from '../cloud/config';
import { SignInLanding } from '../cloud/SignInLanding';
import { DataProvider, useData } from '../data/DataProvider';
import { SessionProvider, useSession } from '../session/session';
import { ToastProvider, useToast } from '../ui/overlays';
import { NotSavedError } from '../data/db';
import { entryCount } from '../lib/dataSafety';
import { requestPersistentStorage } from '../lib/storage';
import { AppShell } from './AppShell';
import { AppErrorBoundary } from './CrashScreen';
import { useReminders } from './reminders';
import { useApplyTheme } from './theme';
import { TasksPage } from '../features/tasks/TasksPage';
import { lazyPage, preloadPages } from './lazyPage';
import { PageLoading } from './PageLoading';

// Tasks, the opening screen, is in the first download. Every other screen is its own file, fetched just after it has opened.
const homeDetails = () => import('../features/home/HomeDetailPages');
const HomeActivityPage = lazyPage(homeDetails, 'HomeActivityPage');
const HomeComingUpPage = lazyPage(homeDetails, 'HomeComingUpPage');
const HomeHealthPage = lazyPage(homeDetails, 'HomeHealthPage');
const HomeSeasonPage = lazyPage(homeDetails, 'HomeSeasonPage');
const PropertyPage = lazyPage(() => import('../features/property/PropertyPage'), 'PropertyPage');
const PropertyDetailsPage = lazyPage(() => import('../features/property/PropertyDetailsPage'), 'PropertyDetailsPage');
const SafetyPage = lazyPage(() => import('../features/safety/SafetyPage'), 'SafetyPage');
const BuyPage = lazyPage(() => import('../features/buy/BuyPage'), 'BuyPage');
const SearchPage = lazyPage(() => import('../features/search/SearchPage'), 'SearchPage');
const SitterPage = lazyPage(() => import('../features/sitter/SitterPage'), 'SitterPage');
const BelongingsPage = lazyPage(() => import('../features/report/BelongingsPage'), 'BelongingsPage');
const ReplacementsPage = lazyPage(() => import('../features/property/ReplacementsPage'), 'ReplacementsPage');
const ReportPage = lazyPage(() => import('../features/report/ReportPage'), 'ReportPage');
const RoomsPage = lazyPage(() => import('../features/property/RoomsPage'), 'RoomsPage');
const RoomPage = lazyPage(() => import('../features/property/RoomPage'), 'RoomPage');
const InventoryPage = lazyPage(() => import('../features/property/InventoryPage'), 'InventoryPage');
const ItemPage = lazyPage(() => import('../features/property/ItemPage'), 'ItemPage');
const CarsPage = lazyPage(() => import('../features/cars/CarsPage'), 'CarsPage');
const systems = () => import('../features/property/SystemsPage');
const SystemPage = lazyPage(systems, 'SystemPage');
const SystemsPage = lazyPage(systems, 'SystemsPage');
const KeysPage = lazyPage(() => import('../features/property/keys/KeysPage'), 'KeysPage');
const KeyPage = lazyPage(() => import('../features/property/keys/KeyPage'), 'KeyPage');
// This is only the screen; its 20 MB of vision libraries load when someone identifies a key.
const IdentifyKeyPage = lazyPage(() => import('../features/property/keys/IdentifyKeyPage'), 'default');
const TaskDetailPage = lazyPage(() => import('../features/tasks/TaskDetailPage'), 'TaskDetailPage');
const AssistantPage = lazyPage(() => import('../features/assistant/AssistantPage'), 'AssistantPage');
const RecordsPage = lazyPage(() => import('../features/records/RecordsPage'), 'RecordsPage');
const RecordPage = lazyPage(() => import('../features/records/RecordPage'), 'RecordPage');
const ServiceHistoryPage = lazyPage(() => import('../features/records/ServiceHistoryPage'), 'ServiceHistoryPage');
const CalendarGuidePage = lazyPage(() => import('../features/settings/CalendarGuidePage'), 'CalendarGuidePage');
const SettingsPage = lazyPage(() => import('../features/settings/SettingsPage'), 'SettingsPage');
const legal = () => import('../features/legal/LegalPages');
const LegalPage = lazyPage(legal, 'LegalPage');
const LicencesPage = lazyPage(legal, 'LicencesPage');
const Onboarding = lazyPage(() => import('../features/onboarding/Onboarding'), 'Onboarding');

const PRELOAD_DELAY_MS = 1500;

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
  // The terms and privacy policy can be read before a home exists.
  if (!session.ready && pathname !== '/welcome' && !pathname.startsWith('/legal/')) return <Navigate to="/welcome" replace />;
  if (session.ready && pathname === '/welcome') return <Navigate to="/tasks" replace />;
  return <>{children}</>;
}

/** Home was its own area once. Its addresses still open what they named, for bookmarks, saved activity and apps already installed. */
function OldHome() {
  const page = useParams()['*'];
  return <Navigate to={page ? `/property/${page}` : '/tasks'} replace />;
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
  useApplyTheme(settings.theme, settings.door);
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
  useEffect(() => {
    const timer = window.setTimeout(preloadPages, PRELOAD_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  // The last net: a save that failed and that no screen reported is never silent.
  const toast = useToast();
  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent) => {
      if (event.reason instanceof NotSavedError) toast('That wasn’t saved. The device may be out of space.', { tone: 'error' });
    };
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, [toast]);
  return null;
}

/** Cloud sync exists only in a build that has a Supabase project; otherwise nothing of it is mounted. */
function MaybeCloud({ children }: { children: ReactNode }) {
  return cloudConfig() ? <CloudProvider>{children}</CloudProvider> : <>{children}</>;
}

export function App() {
  return (
    <AppErrorBoundary>
      <DataProvider fallback={<PageLoading />} errorView={(message) => <StorageError message={message} />}>
        <ToastProvider>
          <MaybeCloud>
            <SessionProvider>
              <Effects />
              <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
                <ScrollToTop />
                <SignInLanding />
                <Gate>
                  <Suspense fallback={<PageLoading />}>
                    <Routes>
                      <Route path="/welcome" element={<Onboarding />} />
                      <Route path="/legal/privacy" element={<LegalPage doc="privacy" />} />
                      <Route path="/legal/terms" element={<LegalPage doc="terms" />} />
                      <Route path="/legal/licences" element={<LicencesPage />} />
                      <Route element={<AppShell />}>
                        <Route path="/tasks" element={<TasksPage />} />
                        <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
                        <Route path="/home/*" element={<OldHome />} />
                        <Route path="/property" element={<PropertyPage />} />
                        <Route path="/property/health" element={<HomeHealthPage />} />
                        <Route path="/property/season" element={<HomeSeasonPage />} />
                        <Route path="/property/coming-up" element={<HomeComingUpPage />} />
                        <Route path="/property/activity" element={<HomeActivityPage />} />
                        <Route path="/property/details" element={<PropertyDetailsPage />} />
                        <Route path="/property/safety" element={<SafetyPage />} />
                        <Route path="/property/buy" element={<BuyPage />} />
                        <Route path="/property/report" element={<ReportPage />} />
                        <Route path="/property/belongings" element={<BelongingsPage />} />
                        <Route path="/property/sitter" element={<SitterPage />} />
                        <Route path="/property/replacements" element={<ReplacementsPage />} />
                        <Route path="/search" element={<SearchPage />} />
                        <Route path="/property/rooms" element={<RoomsPage />} />
                        <Route path="/property/rooms/:roomId" element={<RoomPage />} />
                        <Route path="/property/systems" element={<SystemsPage />} />
                        <Route path="/property/systems/:systemId" element={<SystemPage />} />
                        <Route path="/property/inventory" element={<InventoryPage />} />
                        <Route path="/property/items/:itemId" element={<ItemPage />} />
                        <Route path="/property/cars" element={<CarsPage />} />
                        <Route path="/property/keys" element={<KeysPage />} />
                        <Route path="/property/keys/:keyId" element={<KeyPage />} />
                        <Route
                          path="/property/identify-key"
                          element={<IdentifyKeyPage />}
                        />
                        <Route path="/assistant" element={<AssistantPage />} />
                        <Route path="/records" element={<RecordsPage />} />
                        <Route path="/records/service-history" element={<ServiceHistoryPage />} />
                        <Route path="/records/:recordId" element={<RecordPage />} />
                        <Route path="/settings" element={<SettingsPage />} />
                        <Route path="/settings/calendar" element={<CalendarGuidePage />} />
                        <Route path="*" element={<Navigate to="/tasks" replace />} />
                      </Route>
                    </Routes>
                  </Suspense>
                </Gate>
              </BrowserRouter>
            </SessionProvider>
          </MaybeCloud>
        </ToastProvider>
      </DataProvider>
    </AppErrorBoundary>
  );
}
