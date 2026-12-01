import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Wand2,
  Sun,
  Moon,
  LogOut,
  Palette,
  Sparkles,
  Waves,
  UserRound,
  ChevronRight,
  X
} from 'lucide-react';
import Dialog from './Dialog';
import AppearanceSettings from './AppearanceSettings';
import NotificationBell from './NotificationBell';
import { auth } from '../firebase';
import { signOut } from 'firebase/auth';
import { useExperience } from './AuraExperience';
import { useTheme } from '../contexts/ThemeContext';
import { useAuth } from '../contexts/AuthContext';
import { displayName as formatDisplayName } from '../utils/profile';

import styles from './GlobalNav.module.css';

const PALETTE_META = {
  prism: { label: 'Prism', colors: ['#00ffff', '#a78bfa', '#ff00ff'] },
  aurora: { label: 'Aurora', colors: ['#4de0b0', '#79a8ff', '#49c9cf'] },
  sunset: { label: 'Sunset', colors: ['#ffb36b', '#ed94ad', '#e77aab'] }
};

const GlobalNav = () => {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 72, right: 16 });
  const triggerRef = useRef(null);
  const dropdownRef = useRef(null);

  const { theme, toggleTheme, palette } = useTheme();
  const { vivid, toggle: toggleVivid } = useExperience();
  const { currentUser, userProfile } = useAuth();

  const activePalette = PALETTE_META[palette] || PALETTE_META.prism;
  const resolvedName = userProfile?.displayName
    ? formatDisplayName(userProfile.displayName)
    : currentUser?.displayName
      ? formatDisplayName(currentUser.displayName)
      : 'My Profile';
  const avatarInitial = resolvedName.charAt(0).toUpperCase();

  const computeMenuPosition = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const rightOffset = Math.max(12, window.innerWidth - rect.right);
    setMenuPos({
      top: rect.bottom + 10,
      right: rightOffset
    });
  }, []);

  const handleToggleMenu = () => {
    if (!menuOpen) {
      computeMenuPosition();
      setMenuOpen(true);
    } else {
      setMenuOpen(false);
    }
  };

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event) => {
      const target = event.target;
      if (
        triggerRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return;
      }
      setMenuOpen(false);
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', computeMenuPosition);
    window.addEventListener('scroll', computeMenuPosition, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', computeMenuPosition);
      window.removeEventListener('scroll', computeMenuPosition, true);
    };
  }, [menuOpen, computeMenuPosition]);

  const handleOpenProfile = () => {
    setMenuOpen(false);
    navigate('/profile');
  };

  const handleOpenAppearance = () => {
    setMenuOpen(false);
    setAppearanceOpen(true);
  };

  const handleSignOut = async () => {
    setMenuOpen(false);
    await signOut(auth);
    navigate('/login');
  };

  return (
    <header className={`aura-global-header ${styles.header}`}>
      {/* Brand Logo */}
      <button
        type="button"
        className={`aura-global-brand ${styles.brand}`}
        aria-label="Aura Lists home"
        onClick={() => navigate('/')}
      >
        <Wand2 size={22} color="var(--color-accent-primary)" /> Aura Lists
      </button>

      {/* Decluttered Utility Pill: Notification Bell + User Avatar Menu */}
      <div className={`aura-header-tools ${styles.toolsCluster}`}>
        <NotificationBell />

        <button
          ref={triggerRef}
          type="button"
          className={`${styles.avatarButton} ${menuOpen ? styles.avatarButtonOpen : ''}`}
          aria-label="Open account and appearance menu"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={handleToggleMenu}
        >
          {userProfile?.photoURL ? (
            <img src={userProfile.photoURL} alt={resolvedName} />
          ) : userProfile?.displayName || currentUser?.displayName ? (
            <span className={styles.avatarInitial}>{avatarInitial}</span>
          ) : (
            <UserRound size={17} aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Glassmorphic Account & Appearance Dropdown */}
      {menuOpen &&
        createPortal(
          <div
            ref={dropdownRef}
            className={styles.dropdown}
            style={{ top: `${menuPos.top}px`, right: `${menuPos.right}px` }}
            role="menu"
            aria-label="Account and appearance menu"
          >
            {/* User Identity / Profile Link */}
            <button
              type="button"
              role="menuitem"
              className={styles.profileHeader}
              onClick={handleOpenProfile}
            >
              <span className={styles.profileAvatar} aria-hidden="true">
                {userProfile?.photoURL ? (
                  <img src={userProfile.photoURL} alt="" />
                ) : (
                  avatarInitial
                )}
              </span>
              <span className={styles.profileMeta}>
                <strong>{resolvedName}</strong>
                <span>
                  {userProfile?.username ? `@${userProfile.username}` : 'View profile'}
                </span>
              </span>
              <ChevronRight size={16} className={styles.profileChevron} aria-hidden="true" />
            </button>

            <div className={styles.divider} role="separator" />

            {/* Dark Mode Toggle */}
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={theme === 'dark'}
              className={styles.menuItem}
              onClick={toggleTheme}
            >
              <span className={styles.menuItemLeft}>
                <span className={styles.menuIcon} aria-hidden="true">
                  {theme === 'dark' ? <Moon size={16} /> : <Sun size={16} />}
                </span>
                <span className={styles.menuLabel}>Dark Mode</span>
              </span>
              <span
                className={`${styles.toggleSwitch} ${theme === 'dark' ? styles.toggleSwitchOn : ''}`}
                aria-hidden="true"
              >
                <span className={styles.toggleKnob} />
              </span>
            </button>

            {/* Vivid Motion Toggle */}
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={vivid}
              className={styles.menuItem}
              onClick={toggleVivid}
            >
              <span className={styles.menuItemLeft}>
                <span className={styles.menuIcon} aria-hidden="true">
                  {vivid ? <Sparkles size={16} /> : <Waves size={16} />}
                </span>
                <span className={styles.menuLabel}>Vivid Motion</span>
              </span>
              <span
                className={`${styles.toggleSwitch} ${vivid ? styles.toggleSwitchOn : ''}`}
                aria-hidden="true"
              >
                <span className={styles.toggleKnob} />
              </span>
            </button>

            {/* Theme / Palette Picker */}
            <button
              type="button"
              role="menuitem"
              className={styles.menuItem}
              onClick={handleOpenAppearance}
            >
              <span className={styles.menuItemLeft}>
                <span className={styles.menuIcon} aria-hidden="true">
                  <Palette size={16} />
                </span>
                <span className={styles.menuLabel}>Theme &amp; Palette</span>
              </span>
              <span className={styles.paletteBadge}>
                <span className={styles.paletteSwatches} aria-hidden="true">
                  {activePalette.colors.map((color) => (
                    <i key={color} style={{ background: color }} />
                  ))}
                </span>
                <span>{activePalette.label}</span>
              </span>
            </button>

            <div className={styles.divider} role="separator" />

            {/* Sign Out */}
            <button
              type="button"
              role="menuitem"
              className={`${styles.menuItem} ${styles.signOutItem}`}
              onClick={handleSignOut}
            >
              <span className={styles.menuItemLeft}>
                <span className={styles.menuIcon} aria-hidden="true">
                  <LogOut size={16} />
                </span>
                <span className={styles.menuLabel}>Sign Out</span>
              </span>
            </button>
          </div>,
          document.body
        )}

      {appearanceOpen && (
        <Dialog onClose={() => setAppearanceOpen(false)} labelledBy="appearance-title">
          <div className="aura-preview-header">
            <h2 id="appearance-title">Your atmosphere.</h2>
            <button
              className="aura-icon"
              aria-label="Close appearance"
              onClick={() => setAppearanceOpen(false)}
            >
              <X size={20} />
            </button>
          </div>
          <AppearanceSettings />
        </Dialog>
      )}
    </header>
  );
};

export default GlobalNav;
