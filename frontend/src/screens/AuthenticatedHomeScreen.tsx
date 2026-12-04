import { useScreenHistory } from '../hooks/useScreenHistory';
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Header } from '../components/Header';
import { NotificationBell } from '../components/NotificationBell';
import { BottomTabBar, type TabKey } from '../components/nav/BottomTabBar';
import { SafetyScreen } from './SafetyScreen';
import { ProfileScreen } from './ProfileScreen';
import { PassengerSearchScreen } from './PassengerSearchScreen';
import { TripDetailScreen } from './TripDetailScreen';
import { DriverProfileVehicleScreen } from './DriverProfileVehicleScreen';
import { DriverRouteSetupScreen } from './DriverRouteSetupScreen';
import { DriverTestRouteScreen } from './DriverTestRouteScreen';
import { PublishTripScreen } from './PublishTripScreen';
import { DriverRequestsScreen } from './DriverRequestsScreen';
import { MyTripsScreen } from './MyTripsScreen';
import { MyImpactScreen } from './MyImpactScreen';
import { MyRatingsScreen } from './MyRatingsScreen';
import { MyDocumentsScreen } from './MyDocumentsScreen';
import { EmergencyContactScreen } from './EmergencyContactScreen';
import { AdminPanelScreen } from './admin/AdminPanelScreen';
import { LiveTripScreen } from './LiveTripScreen';
import { UserProfileScreen } from './UserProfileScreen';
import type { PersonRef } from '../types/trust';
import { ActiveTripBanner } from '../components/ActiveTripBanner';
import { RatingReminderBanner } from '../components/trust/RatingReminderBanner';
import { THEME } from '../constants/theme';
import { getDriverRoute } from '../services/tripStorage';
import { useImpact } from '../hooks/useImpact';
import { useNotifications, type NotifSection } from '../hooks/useNotifications';
import { useHomeAgenda, type AgendaRole, type AgendaTrip } from '../hooks/useHomeAgenda';
import {
  ActionTile,
  HeaderGreeting,
  ImpactStrip,
  LaterList,
  NextTripCard,
  PendingRow,
  RoleSwitch,
  StatsPanel,
} from '../components/home/AgendaParts';
import type { UserDTO, TripDTO, DriverRoute } from '../types/api';

interface AuthenticatedHomeScreenProps {
  user: UserDTO;
  onLogout: () => void;
}

type ActiveScreen =
  | 'home'
  | 'passenger_search'
  | 'trip_detail'
  | 'driver_profile_vehicle'
  | 'driver_route_setup'
  | 'driver_test_route'
  | 'publish_trip'
  | 'driver_requests'
  | 'my_trips'
  | 'my_impact'
  | 'edit_trip'
  | 'my_ratings'
  | 'my_documents'
  | 'emergency_contact'
  | 'admin'
  | 'live_trip'
  | 'user_profile'
  | 'safety'
  | 'profile';

/** Pantalla raíz de cada pestaña de la barra inferior. */
const TAB_SCREEN: Record<TabKey, ActiveScreen> = {
  home: 'home',
  trips: 'my_trips',
  safety: 'safety',
  profile: 'profile',
};
const SCREEN_TAB: Partial<Record<ActiveScreen, TabKey>> = {
  home: 'home',
  my_trips: 'trips',
  safety: 'safety',
  profile: 'profile',
};

/** Pantalla a la que lleva cada sección con insignia. */
const SECTION_SCREEN: Record<NotifSection, ActiveScreen> = {
  search: 'passenger_search',
  myTrips: 'my_trips',
  requests: 'driver_requests',
  documents: 'my_documents',
};
const SCREEN_SECTION: Partial<Record<ActiveScreen, NotifSection>> = {
  passenger_search: 'search',
  my_trips: 'myTrips',
  driver_requests: 'requests',
  my_documents: 'documents',
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export const AuthenticatedHomeScreen: React.FC<AuthenticatedHomeScreenProps> = ({
  user,
  onLogout,
}) => {
  // Rol de seguridad que entrega la API; ser conductor o pasajero no es un rol.
  const isAdmin = user.role === 'admin';
  const { community, communityStatus, mine, version: impactVersion, refresh: refreshImpact } = useImpact();
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('home');
  // Viaje que se está editando y a dónde regresar al terminar
  const [editingTrip, setEditingTrip] = useState<TripDTO | null>(null);
  const [editReturnTo, setEditReturnTo] = useState<ActiveScreen>('my_trips');
  const [selectedTrip, setSelectedTrip] = useState<TripDTO | null>(null);
  // Pantalla a la que regresa el detalle del viaje (búsqueda o mis viajes)
  const [detailReturnTo, setDetailReturnTo] = useState<ActiveScreen>('passenger_search');
  const [currentRoute, setCurrentRoute] = useState<DriverRoute | null>(null);
  const [emergencyReturnTo, setEmergencyReturnTo] = useState<ActiveScreen | null>(null);
  // Desde Seguridad > Reportar, Mis viajes abre en "Completados"; al salir vuelve a lo normal.
  const [myTripsFilter, setMyTripsFilter] = useState<'finished' | null>(null);

  const [routeReturnTo, setRouteReturnTo] = useState<ActiveScreen>('home');
  // Última pestaña visitada: las subpantallas regresan a ella.
  const [lastTab, setLastTab] = useState<TabKey>('home');
  // A dónde regresa "Publicar viaje": a la pestaña si se abrió desde ahí, o a la prueba de ruta.
  const [publishReturnTo, setPublishReturnTo] = useState<ActiveScreen>('driver_test_route');
  // RF-31 · viaje en curso que se está siguiendo y a dónde regresar
  const [liveTrip, setLiveTrip] = useState<TripDTO | null>(null);
  const [liveReturnTo, setLiveReturnTo] = useState<ActiveScreen>('my_trips');
  // Perfil de la otra persona de un viaje finalizado (se vuelve al detalle de ese viaje)
  const [profileTarget, setProfileTarget] = useState<{ tripId: string; user: PersonRef; role: 'driver' | 'passenger' } | null>(null);
  const { unread: unreadCount, openCenter, badges, markSectionSeen, registerNavigator } = useNotifications();

  // Al volver al inicio se refresca el total (la primera carga la hace ImpactProvider).
  const firstHome = useRef(true);
  const [homeVisit, setHomeVisit] = useState(0);
  useEffect(() => {
    if (activeScreen !== 'home') return;
    if (firstHome.current) { firstHome.current = false; return; }
    refreshImpact();
    setHomeVisit((v) => v + 1);
  }, [activeScreen, refreshImpact]);

  // Agenda del inicio: se recarga al volver al inicio o cuando cambia el impacto (se finalizó un viaje).
  const agenda = useHomeAgenda(user, `${homeVisit}:${impactVersion}`);
  // Sin elección del usuario: pasajero, salvo que solo tenga viajes como conductor.
  const [roleChoice, setRoleChoice] = useState<AgendaRole | null>(null);
  const role: AgendaRole = roleChoice ?? (!agenda.nextPassenger && agenda.nextDriver ? 'driver' : 'passenger');

  const startEditing = (trip: TripDTO, returnTo: ActiveScreen) => {
    setEditingTrip(trip);
    setEditReturnTo(returnTo);
    setActiveScreen('edit_trip');
  };

  const navigate = (screen: ActiveScreen) => {
    if (screen !== 'my_trips' && screen !== 'trip_detail') setMyTripsFilter(null);
    setActiveScreen(screen);
    const tab = SCREEN_TAB[screen];
    if (tab) setLastTab(tab);
    // Al entrar a una sección su insignia se da por vista.
    const section = SCREEN_SECTION[screen];
    if (section) markSectionSeen(section);
  };

  // Botón atrás del navegador (web) y del teléfono (Android) dentro de la app.
  useScreenHistory(activeScreen, navigate);

  // Las alertas y la bandeja pueden llevar directo a una sección.
  useEffect(() => {
    registerNavigator((section) => navigate(SECTION_SCREEN[section]));
    return () => registerNavigator(null);
  });

  const openLive = (trip: TripDTO, returnTo: ActiveScreen) => {
    setLiveTrip(trip);
    setLiveReturnTo(returnTo);
    setActiveScreen('live_trip');
  };

  /** Regresa a la pestaña desde la que se abrió la subpantalla. */
  const goHome = () => {
    if (TAB_SCREEN[lastTab] !== 'my_trips') setMyTripsFilter(null);
    setActiveScreen(TAB_SCREEN[lastTab]);
    setSelectedTrip(null);
  };

  /** Ruta habitual: si ya existe se prueba, si no se configura (como hacía el menú lateral). */
  const openDriverRoute = () => {
    setRouteReturnTo(TAB_SCREEN[lastTab]);
    navigate(getDriverRoute() ? 'driver_test_route' : 'driver_route_setup');
  };

  const openPublish = (returnTo: ActiveScreen) => {
    setPublishReturnTo(returnTo);
    navigate('publish_trip');
  };

  /** Envuelve una pantalla raíz con la barra inferior. */
  const withTabs = (tab: TabKey, screen: React.ReactNode) => (
    <View style={styles.tabLayout}>
      <View style={styles.tabContent}>{screen}</View>
      <BottomTabBar
        active={tab}
        onSelect={(t) => navigate(TAB_SCREEN[t])}
        onSearch={() => navigate('passenger_search')}
        onPublish={() => openPublish(TAB_SCREEN[tab])}
      />
    </View>
  );

  // ── Subpantallas ────────────────────────────────────────────────
  if (activeScreen === 'passenger_search') {
    return (
      <PassengerSearchScreen
        currentUser={user}
        onBackToHome={goHome}
        onSelectTrip={(trip) => {
          setSelectedTrip(trip);
          setDetailReturnTo('passenger_search');
          setActiveScreen('trip_detail');
        }}
      />
    );
  }

  if (activeScreen === 'live_trip' && liveTrip) {
    return (
      <LiveTripScreen
        key={liveTrip.id}
        trip={liveTrip}
        currentUser={user}
        onBack={() => navigate(liveReturnTo)}
        onFinished={() => { setLiveTrip(null); navigate('my_trips'); }}
        onAddEmergencyContact={() => { setEmergencyReturnTo('live_trip'); navigate('emergency_contact'); }}
      />
    );
  }

  if (activeScreen === 'user_profile' && profileTarget) {
    return (
      <UserProfileScreen
        key={`${profileTarget.tripId}:${profileTarget.user.id}`}
        tripId={profileTarget.tripId}
        person={profileTarget.user}
        role={profileTarget.role}
        onBack={() => navigate(selectedTrip ? 'trip_detail' : detailReturnTo)}
      />
    );
  }

  if (activeScreen === 'trip_detail' && selectedTrip) {
    return (
      <TripDetailScreen
        trip={selectedTrip}
        currentUser={user}
        onBack={() => navigate(detailReturnTo)}
        onTripUpdated={(updatedTrip) => setSelectedTrip(updatedTrip)}
        onEditTrip={(t) => startEditing(t, 'trip_detail')}
        onOpenLive={(t) => openLive(t, 'trip_detail')}
        onOpenProfile={(u, role) => {
          setProfileTarget({ tripId: selectedTrip.id, user: u, role });
          setActiveScreen('user_profile');
        }}
      />
    );
  }

  if (activeScreen === 'driver_profile_vehicle') {
    return (
      <DriverProfileVehicleScreen
        currentUser={user}
        onBack={goHome}
        onGoToRouteSetup={() => {
          setRouteReturnTo('driver_profile_vehicle');
          navigate('driver_route_setup');
        }}
      />
    );
  }

  if (activeScreen === 'driver_route_setup') {
    return (
      <DriverRouteSetupScreen
        currentUser={user}
        onBack={() => {
          const target = routeReturnTo;
          setRouteReturnTo('home');
          navigate(target);
        }}
        onContinueToTestRoute={(route) => {
          setCurrentRoute(route);
          navigate('driver_test_route');
        }}
      />
    );
  }

  if (activeScreen === 'driver_test_route') {
    const route = currentRoute ?? getDriverRoute();
    if (!route) {
      // Si no hay ruta, redirige a configurarla
      navigate('driver_route_setup');
      return null;
    }
    return (
      <DriverTestRouteScreen
        currentUser={user}
        route={route}
        onBack={() => navigate('driver_route_setup')}
        onSuccessFinished={() => openPublish('driver_test_route')}
      />
    );
  }

  if (activeScreen === 'publish_trip') {
    return (
      <PublishTripScreen
        currentUser={user}
        onBack={() => navigate(publishReturnTo)}
        onGoToVehicleSetup={() => navigate('driver_profile_vehicle')}
        onGoToRouteSetup={() => {
          setRouteReturnTo('driver_profile_vehicle');
          navigate('driver_route_setup');
        }}
        onSuccessPublished={() => navigate('my_trips')}
      />
    );
  }

  if (activeScreen === 'edit_trip' && editingTrip) {
    return (
      <PublishTripScreen
        currentUser={user}
        editingTrip={editingTrip}
        onBack={() => navigate(editReturnTo)}
        onGoToVehicleSetup={() => navigate('driver_profile_vehicle')}
        onGoToRouteSetup={() => {
          setRouteReturnTo('driver_profile_vehicle');
          navigate('driver_route_setup');
        }}
        onSuccessPublished={() => navigate('my_trips')}
        onSuccessEdited={(updated) => {
          setEditingTrip(null);
          if (editReturnTo === 'trip_detail') setSelectedTrip(updated);
          navigate(editReturnTo);
        }}
      />
    );
  }

  if (activeScreen === 'my_impact') {
    return (
      <MyImpactScreen
        currentUser={user}
        onBack={goHome}
        onGoToSearch={() => navigate('passenger_search')}
      />
    );
  }

  if (activeScreen === 'my_ratings') {
    return <MyRatingsScreen currentUser={user} onBack={goHome} onGoToMyTrips={() => navigate('my_trips')} />;
  }

  if (activeScreen === 'my_documents') {
    return <MyDocumentsScreen onBack={goHome} />;
  }

  if (activeScreen === 'emergency_contact') {
    // Desde el viaje en vivo se vuelve al viaje; desde Seguridad, a la pestaña.
    return (
      <EmergencyContactScreen
        onBack={() => {
          if (emergencyReturnTo) {
            setEmergencyReturnTo(null);
            navigate(emergencyReturnTo);
          } else goHome();
        }}
      />
    );
  }

  // El panel solo existe para administradores (la API además rechaza a cualquier otro con 403).
  if (activeScreen === 'admin' && isAdmin) {
    return <AdminPanelScreen currentUser={user} onExit={goHome} />;
  }

  if (activeScreen === 'driver_requests') {
    return (
      <DriverRequestsScreen
        currentUser={user}
        onBack={goHome}
      />
    );
  }

  if (activeScreen === 'my_trips') {
    return withTabs(
      'trips',
      <MyTripsScreen
        key={myTripsFilter ?? 'default'}
        currentUser={user}
        initialStatusFilter={myTripsFilter ?? undefined}
        onSelectTripDetail={(trip) => {
          setSelectedTrip(trip);
          setDetailReturnTo('my_trips');
          setActiveScreen('trip_detail');
        }}
        onGoToRequests={() => navigate('driver_requests')}
        onGoToPublishTrip={() => openPublish('my_trips')}
        onEditTrip={(t) => startEditing(t, 'my_trips')}
        onOpenLive={(t) => openLive(t, 'my_trips')}
      />,
    );
  }

  if (activeScreen === 'safety') {
    return withTabs(
      'safety',
      <SafetyScreen
        currentUser={user}
        onOpenNotifications={openCenter}
        onOpenEmergencyContact={() => navigate('emergency_contact')}
        onOpenRatings={() => navigate('my_ratings')}
        onOpenMyTrips={() => { setMyTripsFilter('finished'); navigate('my_trips'); }}
        onOpenLive={(t) => openLive(t, 'safety')}
      />,
    );
  }

  if (activeScreen === 'profile') {
    return withTabs(
      'profile',
      <ProfileScreen
        currentUser={user}
        onOpenNotifications={openCenter}
        onOpenVehicle={() => navigate('driver_profile_vehicle')}
        onOpenRoute={openDriverRoute}
        onOpenRequests={() => navigate('driver_requests')}
        onOpenDocuments={() => navigate('my_documents')}
        onOpenImpact={() => navigate('my_impact')}
        onOpenAdmin={() => navigate('admin')}
        onLogout={onLogout}
      />,
    );
  }


  // ── Inicio (agenda) ───────────────────────────────────────────────────────
  const openAgendaTrip = (item: AgendaTrip) => {
    setSelectedTrip(item.trip);
    setDetailReturnTo('home');
    setActiveScreen('trip_detail');
  };
  const nextTrip = role === 'driver' ? agenda.nextDriver : agenda.nextPassenger;

  const pending: { key: NotifSection; icon: React.ComponentProps<typeof MaterialCommunityIcons>['name']; text: string; critical: boolean }[] = [];
  if (badges.myTrips.count > 0) {
    pending.push({
      key: 'myTrips',
      icon: badges.myTrips.critical ? 'alert-circle-outline' : 'bell-ring-outline',
      text: `${plural(badges.myTrips.count, 'novedad', 'novedades')} en tus viajes`,
      critical: badges.myTrips.critical,
    });
  }
  if (badges.requests.count > 0) {
    pending.push({
      key: 'requests',
      icon: 'account-multiple-plus-outline',
      text: plural(badges.requests.count, 'solicitud nueva', 'solicitudes nuevas'),
      critical: false,
    });
  }
  if (badges.documents.count > 0) {
    pending.push({
      key: 'documents',
      icon: 'file-document-outline',
      text: badges.documents.critical ? 'Revisa tus documentos' : 'Hay novedades en tus documentos',
      critical: badges.documents.critical,
    });
  }

  return withTabs(
    'home',
    <>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Header
          showCampusBadge={false}
          rightElement={
            <View style={styles.headerActions}>
              <NotificationBell unreadCount={unreadCount} onPress={openCenter} />
              {isAdmin && (
                <TouchableOpacity
                  style={styles.adminBtn}
                  onPress={() => navigate('admin')}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Abrir el panel de administración"
                >
                  <MaterialCommunityIcons name="shield-account-outline" size={24} color={THEME.colors.accent} />
                </TouchableOpacity>
              )}
            </View>
          }
        >
          <HeaderGreeting user={user} />
          <StatsPanel rating={agenda.rating} mine={mine} onPress={() => navigate('my_ratings')} />
        </Header>

        <View style={styles.body}>
          <ActiveTripBanner currentUser={user} onOpen={(t) => openLive(t, 'home')} />

          <RatingReminderBanner />

          {pending.map((p) => (
            <PendingRow
              key={p.key}
              icon={p.icon}
              text={p.text}
              critical={p.critical}
              onPress={() => navigate(SECTION_SCREEN[p.key])}
            />
          ))}

          <RoleSwitch role={role} onChange={setRoleChoice} />

          <NextTripCard
            role={role}
            item={nextTrip}
            status={agenda.status}
            error={agenda.error}
            onOpen={openAgendaTrip}
            onEmptyAction={() => (role === 'driver' ? openPublish('home') : navigate('passenger_search'))}
            onRetry={agenda.reload}
          />

          <View style={styles.actions}>
            <ActionTile
              icon="magnify"
              title="Buscar viaje"
              sub={badges.search.count > 0 ? plural(badges.search.count, 'viaje nuevo', 'viajes nuevos') : 'Lugares hacia el campus'}
              badge={badges.search.count}
              onPress={() => navigate('passenger_search')}
            />
            <ActionTile
              icon="car-arrow-right"
              title="Publicar viaje"
              sub="Ofrece tus lugares"
              onPress={() => openPublish('home')}
            />
          </View>

          <LaterList items={agenda.later} onOpen={openAgendaTrip} />

          <ImpactStrip
            community={community}
            status={communityStatus}
            mine={mine}
            onPress={() => navigate('my_impact')}
            onRetry={refreshImpact}
          />

        </View>
      </ScrollView>
    </>,
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  content: {
    paddingBottom: 40,
  },
  body: {
    padding: 16,
    gap: 16,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  adminBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
  },
  tabLayout: {
    flex: 1,
  },
  tabContent: {
    flex: 1,
  },
});
