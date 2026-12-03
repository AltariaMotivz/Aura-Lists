import React, { useState } from 'react';
import { Sparkles, ArrowRight, LogOut } from 'lucide-react';
import { signOut } from 'firebase/auth';
import { doc, setDoc, deleteField } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import { EnergyToggle } from './AuraExperience';
import { buildSearchableArray } from '../utils/search';
import {
  isLegacyPhoneName,
  validateProfileFields,
  MAX_DISPLAY_NAME_LENGTH
} from '../utils/profile';
import { maskPhoneNumber } from '../utils/phone';
import { syncPhoneLookup } from '../utils/phoneLookup';

export default function ProfileSetup() {
  const { currentUser, userProfile, setUserProfile } = useAuth();
  const initialName =
    userProfile?.displayName && !isLegacyPhoneName(userProfile.displayName)
      ? userProfile.displayName
      : '';
  const initialUsername = userProfile?.username || '';
  const initialDiscoverable = userProfile?.discoverableByPhone !== false;

  const [name, setName] = useState(initialName);
  const [username, setUsername] = useState(initialUsername);
  const [discoverableByPhone, setDiscoverableByPhone] = useState(initialDiscoverable);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const maskedPhone = maskPhoneNumber(currentUser?.phoneNumber);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!currentUser?.uid || busy) return;

    const check = validateProfileFields({ displayName: name, username });
    if (!check.valid) {
      setError(check.error);
      return;
    }

    setBusy(true);
    setError('');

    try {
      const now = new Date().toISOString();
      const searchableArray = buildSearchableArray(check.displayName, check.username);
      const profileChanges = {
        displayName: check.displayName,
        username: check.username,
        searchableArray,
        discoverableByPhone,
        createdAt: userProfile?.createdAt || now
      };

      await setDoc(
        doc(db, 'users', currentUser.uid),
        { ...profileChanges, phoneNumber: deleteField() },
        { merge: true }
      );

      if (currentUser.phoneNumber) {
        await syncPhoneLookup(currentUser.uid, currentUser.phoneNumber, discoverableByPhone);
      }

      setUserProfile((previous) => {
        const next = { ...(previous || {}), ...profileChanges };
        delete next.phoneNumber;
        return next;
      });
    } catch {
      setError('Could not save your profile right now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (busy) return;
    try {
      await signOut(auth);
    } catch {
      setError('Could not sign out right now. Please try again.');
    }
  };

  return (
    <div className="aura-gateway">
      <header className="aura-gateway-header">
        <div className="aura-gateway-brand">
          <Sparkles size={24} aria-hidden="true" /> Aura Lists
        </div>
        <EnergyToggle />
      </header>

      <main className="aura-gateway-main aura-onboarding-main">
        <section className="aura-auth-stage" aria-label="Complete your profile">
          <div className="glass-panel aura-enter aura-auth-panel aura-onboarding-panel">
            <span className="aura-eyebrow">Almost there</span>
            <h2 style={{ marginBottom: '0.5rem', color: 'var(--color-text-primary)' }}>
              Make yourself known.
            </h2>
            <p style={{ color: 'var(--color-text-secondary)', marginBottom: '1.75rem', fontSize: '0.9rem', lineHeight: 1.6 }}>
              Add your name and username so friends can recognize and find your wishlist.
            </p>

            <form className="aura-onboarding-form" onSubmit={handleSubmit}>
              <label className="aura-onboarding-field">
                <span>Display name</span>
                <input
                  className="input-field"
                  type="text"
                  autoComplete="name"
                  placeholder="Your name"
                  maxLength={MAX_DISPLAY_NAME_LENGTH}
                  value={name}
                  onChange={(e) => { setName(e.target.value); setError(''); }}
                  required
                />
              </label>

              <label className="aura-onboarding-field">
                <span>Username</span>
                <div className="aura-username-input">
                  <span aria-hidden="true">@</span>
                  <input
                    className="input-field"
                    type="text"
                    autoComplete="username"
                    placeholder="your_username"
                    pattern="@?[A-Za-z0-9_]{3,30}"
                    title="3–30 letters, numbers, or underscores"
                    value={username}
                    onChange={(e) => { setUsername(e.target.value.replace(/^@+/, '')); setError(''); }}
                    required
                  />
                </div>
                <small>3–30 letters, numbers, or underscores.</small>
              </label>

              {currentUser?.phoneNumber && (
                <div className="aura-onboarding-privacy">
                  <div>
                    <strong id="onboarding-phone-label">Findable by phone number</strong>
                    <p id="onboarding-phone-desc">
                      Let friends with your number{maskedPhone ? ` (${maskedPhone})` : ''} find you. Hashed and never shown publicly.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    className="aura-switch"
                    aria-checked={discoverableByPhone}
                    aria-labelledby="onboarding-phone-label"
                    aria-describedby="onboarding-phone-desc"
                    disabled={busy}
                    onClick={() => setDiscoverableByPhone((prev) => !prev)}
                  >
                    <span className="aura-switch-thumb" aria-hidden="true" />
                  </button>
                </div>
              )}

              <button type="submit" className="btn-primary" disabled={busy || !name.trim() || !username.trim()}>
                {busy ? 'Setting up your universe…' : 'Enter my universe'} {!busy && <ArrowRight size={18} aria-hidden="true" />}
              </button>
            </form>

            {error && <p role="alert" className="aura-error" style={{ marginTop: '1rem' }}>{error}</p>}

            <button
              type="button"
              className="aura-onboarding-signout"
              onClick={handleSignOut}
              disabled={busy}
            >
              <LogOut size={14} aria-hidden="true" /> Use a different phone number
            </button>
          </div>
        </section>
      </main>

      <footer className="aura-gateway-footer">Good things start with a little wish.</footer>
    </div>
  );
}
