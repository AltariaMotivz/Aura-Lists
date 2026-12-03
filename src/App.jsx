import React, { useState, useEffect, lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { db } from './firebase';
import { doc, getDoc, setDoc, collection, onSnapshot } from 'firebase/firestore';
import useUserLists from './hooks/useUserLists';
import { ALL_LISTS_ID } from './utils/lists';
import AuthGateway from './components/AuthGateway';
import ProfileSetup from './components/ProfileSetup';
import { needsProfileSetup } from './utils/profile';
import GlobalNav from './components/GlobalNav';
import MobileNavigation from './components/MobileNavigation';
import AstralSidebar from './components/AstralSidebar';
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Friends = lazy(() => import('./pages/Friends'));
const Profile = lazy(() => import('./pages/Profile'));
const MyWishlist = lazy(() => import('./pages/MyWishlist'));
const Archive = lazy(() => import('./pages/Archive'));
const FriendWishlist = lazy(() => import('./pages/FriendWishlist'));
import AuraExperience from './components/AuraExperience';
import './index.css';
import styles from './components/AppLayout.module.css';

// Protected Route Wrapper
const PrivateRoute = ({ children }) => {
  const { currentUser, userProfile, profileLoading } = useAuth();
  const location = useLocation();
  if (!currentUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  if (profileLoading) {
    return <div className="page-loading" role="status">Opening your universe…</div>;
  }
  if (needsProfileSetup(userProfile)) {
    return <ProfileSetup />;
  }
  return children;
};

const LoginRoute = () => {
  const { currentUser } = useAuth();
  const location = useLocation();
  const from = location.state?.from;
  const destination = from?.pathname && from.pathname !== '/login'
    ? `${from.pathname}${from.search || ''}`
    : '/';
  return !currentUser ? <AuthGateway /> : <Navigate to={destination} replace />;
};

const AppLayout = () => {
  const { currentUser, userProfile } = useAuth();
  const [activeListId, setActiveListId] = useState(ALL_LISTS_ID);
  const [friends, setFriends] = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(true);
  const [friendsError, setFriendsError] = useState('');

  const { lists: userLists, loading: loadingLists } = useUserLists(currentUser?.uid, {
    autoSeed: true,
    listsSeeded: Boolean(userProfile?.listsSeeded),
    includePrivate: true
  });

  // Derive safe activeListId so deleting a list on another device never strands the user
  const resolvedActiveListId =
    activeListId === ALL_LISTS_ID || loadingLists || userLists.some(l => l.id === activeListId)
      ? activeListId
      : ALL_LISTS_ID;

  // Global fetch for Friends List
  useEffect(() => {
    if (!currentUser) return;

    let isMounted = true;
    let latestRequest = 0;
    const friendsRef = collection(db, 'users', currentUser.uid, 'friends');

    const unsubscribe = onSnapshot(friendsRef, async (snapshot) => {
      if (!isMounted) return;
      const request = ++latestRequest;
      const results = await Promise.allSettled(snapshot.docs.map(async (d) => {
        const profileDoc = await getDoc(doc(db, 'users', d.id));
        return profileDoc.exists() ? { id: profileDoc.id, ...profileDoc.data() } : null;
      }));
      if (isMounted && request === latestRequest) {
        const validFriends = results.filter(result => result.status === 'fulfilled').map(result => result.value).filter(Boolean);
        setFriendsError(results.some(result => result.status === 'rejected') ? 'Some connections could not load. Refresh to try again.' : '');
        validFriends.sort((a, b) => {
          const nameA = (a.displayName || '').toLowerCase();
          const nameB = (b.displayName || '').toLowerCase();
          return nameA.localeCompare(nameB);
        });
        setFriends(validFriends);
        setLoadingFriends(false);

        // Background self-healing: ensure follower record exists for each friend currentUser follows
        snapshot.docs.forEach(d => {
          setDoc(doc(db, 'users', d.id, 'followers', currentUser.uid), {
            followerId: currentUser.uid,
            followedAt: d.data().addedAt || new Date().toISOString()
          }, { merge: true }).catch(() => {});
        });
      }
    }, (error) => {
      console.error("Error fetching friends:", error);
      if (isMounted) {setLoadingFriends(false);setFriendsError('Your connections could not load. Refresh to try again.');}
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [currentUser]);

  if (!currentUser) {
    return (
      <div className="app-container">
        <main className="page-container">
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="app-container">
      {/* Invisible SVG for Liquid Glass Noise Filter */}
      <svg style={{ position: 'absolute', width: 0, height: 0, pointerEvents: 'none' }}>
        <filter id="liquid-noise">
          <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="3" result="noise" />
          <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.5 0" in="noise" result="coloredNoise" />
          <feComposite operator="in" in="coloredNoise" in2="SourceGraphic" result="composite" />
          <feBlend mode="overlay" in="composite" in2="SourceGraphic" />
        </filter>
      </svg>

      <GlobalNav />
      <MobileNavigation />
      <div className={styles.astralLayout}>
        <AstralSidebar
          activeListId={resolvedActiveListId}
          setActiveListId={setActiveListId}
          userLists={userLists}
          loadingLists={loadingLists}
          friends={friends}
          loadingFriends={loadingFriends}
        />
        <main className={styles.mainArea}>
          {friendsError && <p role="alert" className="aura-error">{friendsError} <button className="btn-glossy" onClick={()=>window.location.reload()}>Refresh</button></p>}
          <Outlet context={{ activeListId: resolvedActiveListId, setActiveListId, userLists, loadingLists, friends, loadingFriends }} />
        </main>
      </div>
    </div>
  );
};

const AppContent = () => {
  return (
    <Router>
      <Suspense fallback={<div className="page-loading" role="status">Opening your universe…</div>}>
      <Routes>
        <Route path="/login" element={<LoginRoute />} />

        <Route element={<PrivateRoute><AppLayout /></PrivateRoute>}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/friends" element={<Friends />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/my-wishlist" element={<MyWishlist />} />
          <Route path="/archive" element={<Archive />} />
          <Route path="/received-gifts" element={<Navigate to="/archive" replace />} />
          <Route path="/friend/:friendId" element={<FriendWishlist />} />
        </Route>

        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      </Suspense>
    </Router>
  );
};

function App() {
  return (
    <ThemeProvider>
      <AuraExperience>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
      </AuraExperience>
    </ThemeProvider>
  );
}

export default App;
