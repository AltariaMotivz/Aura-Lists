import React, { useState } from 'react';
import { Shield, Check } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { maskPhoneNumber } from '../utils/phone';
import { setPhoneDiscoverability } from '../utils/phoneLookup';

export default function PhonePrivacySettings() {
  const { currentUser, userProfile, setUserProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const discoverable = userProfile?.discoverableByPhone !== false;
  const maskedPhone = maskPhoneNumber(currentUser?.phoneNumber);

  const handleToggle = async () => {
    if (!currentUser?.uid || busy) return;
    const nextValue = !discoverable;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await setPhoneDiscoverability(currentUser.uid, currentUser.phoneNumber, nextValue);
      setUserProfile((previous) => {
        if (!previous) return { discoverableByPhone: nextValue };
        const next = { ...previous, discoverableByPhone: nextValue };
        delete next.phoneNumber;
        return next;
      });
      setNotice(
        nextValue
          ? 'Phone lookup enabled. Friends with your number can find you.'
          : 'Phone lookup turned off. Your number was removed from search.'
      );
    } catch {
      setError('Could not update your privacy setting. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="glass-panel profile-privacy" aria-label="Privacy settings">
      <div className="profile-privacy-header">
        <Shield size={18} aria-hidden="true" />
        <h3>Privacy &amp; discovery</h3>
      </div>
      <div className="profile-privacy-row">
        <div className="profile-privacy-copy">
          <strong id="phone-discovery-label">Allow friends to find me by phone number</strong>
          <p id="phone-discovery-desc">
            {discoverable
              ? `Friends who know your full number${maskedPhone ? ` (${maskedPhone})` : ''} can look up your profile. Your number is hashed and never shown publicly.`
              : 'Your phone number cannot be used to find you. Friends can still search by your name or @username.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          className="aura-switch"
          aria-checked={discoverable}
          aria-labelledby="phone-discovery-label"
          aria-describedby="phone-discovery-desc"
          disabled={busy || !currentUser?.phoneNumber}
          onClick={handleToggle}
        >
          <span className="aura-switch-thumb" aria-hidden="true" />
        </button>
      </div>
      {!currentUser?.phoneNumber && (
        <p className="profile-privacy-hint">No phone number is linked to this account.</p>
      )}
      {error && <p role="alert" className="aura-error">{error}</p>}
      {notice && <p role="status" className="universe-notice"><Check size={16} />{notice}</p>}
    </section>
  );
}
