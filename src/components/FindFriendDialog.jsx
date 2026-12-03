import React, { useRef, useState } from 'react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { Search, UserPlus, Check, X, MessageSquare, Share2, Copy } from 'lucide-react';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import Dialog from './Dialog';
import { displayName } from '../utils/profile';
import { followUser } from '../utils/social';
import { normalizePhoneNumber, looksLikePhoneInput } from '../utils/phone';
import { findUserByPhone } from '../utils/phoneLookup';

export default function FindFriendDialog({ friends = [], onClose }) {
  const { currentUser } = useAuth();
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [searched, setSearched] = useState(false);
  const [searchMeta, setSearchMeta] = useState({ mode: 'text', normalizedPhone: null, matchedSelf: false });
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(null);
  const [added, setAdded] = useState([]);
  const [error, setError] = useState('');
  const [inviteNotice, setInviteNotice] = useState('');
  const request = useRef(0);

  const find = async event => {
    event.preventDefault();
    const raw = search.trim();
    if (!raw) return;

    const normalizedPhone = normalizePhoneNumber(raw);
    const isPhoneAttempt = !normalizedPhone && looksLikePhoneInput(raw);
    const term = raw.replace(/^@/, '').toLowerCase();
    if (!normalizedPhone && !term) return;

    const attempt = ++request.current;
    setBusy(true);
    setError('');
    setInviteNotice('');
    setSearched(false);
    setResults([]);

    try {
      if (normalizedPhone) {
        const ownPhone = normalizePhoneNumber(currentUser?.phoneNumber);
        if (ownPhone && ownPhone === normalizedPhone) {
          if (attempt === request.current) {
            setSearchMeta({ mode: 'phone', normalizedPhone, matchedSelf: true });
            setResults([]);
            setSearched(true);
          }
          return;
        }

        const matchedUser = await findUserByPhone(normalizedPhone);
        if (attempt === request.current) {
          if (matchedUser && matchedUser.id === currentUser.uid) {
            setSearchMeta({ mode: 'phone', normalizedPhone, matchedSelf: true });
            setResults([]);
          } else {
            setSearchMeta({ mode: 'phone', normalizedPhone, matchedSelf: false });
            setResults(matchedUser ? [matchedUser] : []);
          }
          setSearched(true);
        }
      } else {
        const snapshot = await getDocs(query(collection(db, 'users'), where('searchableArray', 'array-contains', term)));
        if (attempt === request.current) {
          setSearchMeta({
            mode: isPhoneAttempt ? 'partial-phone' : 'text',
            normalizedPhone: null,
            matchedSelf: false
          });
          setResults(snapshot.docs.map(d => ({ id: d.id, ...d.data() })).filter(user => user.id !== currentUser.uid));
          setSearched(true);
        }
      }
    } catch {
      if (attempt === request.current) setError('Could not search right now. Please try again.');
    } finally {
      if (attempt === request.current) setBusy(false);
    }
  };

  const add = async id => {
    setAdding(id);
    setError('');
    try {
      await followUser(currentUser, id);
      setAdded(previous => [...previous, id]);
    } catch {
      setError('That connection could not be saved. Try again.');
    } finally {
      setAdding(null);
    }
  };

  const inviteUrl = `${window.location.origin}/friend/${currentUser.uid}`;
  const inviteMessage = `Join me on Aura Lists so we can share wishlists and gift ideas: ${inviteUrl}`;
  const smsHref = searchMeta.normalizedPhone
    ? `sms:${searchMeta.normalizedPhone}?body=${encodeURIComponent(inviteMessage)}`
    : '';

  const handleShareInvite = async () => {
    setInviteNotice('');
    setError('');
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Join me on Aura Lists',
          text: 'Join me on Aura Lists so we can share wishlists and gift ideas!',
          url: inviteUrl
        });
        setInviteNotice('Invite shared!');
      } else {
        await navigator.clipboard.writeText(inviteMessage);
        setInviteNotice('Invite link copied to clipboard.');
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        try {
          await navigator.clipboard.writeText(inviteMessage);
          setInviteNotice('Invite link copied to clipboard.');
        } catch {
          setError('Could not copy invite link. Please try again.');
        }
      }
    }
  };

  const handleCopyInvite = async () => {
    setInviteNotice('');
    setError('');
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setInviteNotice('Invite link copied!');
    } catch {
      setError('Could not copy invite link. Please try again.');
    }
  };

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <Dialog onClose={() => { if (!adding) onClose(); }} labelledBy="find-friend-title">
      <div className="aura-preview-header">
        <div>
          <span className="aura-eyebrow">Expand your orbit</span>
          <h2 id="find-friend-title">Find your people.</h2>
        </div>
        <button className="aura-icon" aria-label="Close friend search" disabled={!!adding} onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <p className="aura-preview-description">
        Search by name, @username, or full phone number.
      </p>
      <form className="universe-find-form" onSubmit={find}>
        <input
          className="input-field"
          aria-label="Name, username, or phone number"
          placeholder="Name, @username, or phone"
          value={search}
          onChange={event => {
            setSearch(event.target.value);
            request.current++;
            setBusy(false);
            setSearched(false);
            setResults([]);
            setInviteNotice('');
            setError('');
          }}
          required
        />
        <button className="btn-primary" aria-label="Search for a friend" disabled={busy || !search.trim()}>
          <Search size={18} />
        </button>
      </form>
      <div className="universe-search-results" aria-live="polite">
        {busy && <p>Looking for your people…</p>}
        {searched && !results.length && searchMeta.matchedSelf && (
          <p>That’s your own phone number.</p>
        )}
        {searched && !results.length && !searchMeta.matchedSelf && searchMeta.mode === 'phone' && (
          <div className="universe-invite-prompt">
            <div>
              <strong>Not on Aura Lists yet?</strong>
              <p>
                No account matched that number (or they’ve turned off phone lookup). Send them an invite to join your orbit.
              </p>
            </div>
            <div className="universe-invite-actions">
              {smsHref && (
                <a className="btn-primary" href={smsHref}>
                  <MessageSquare size={15} />
                  Text invite
                </a>
              )}
              {canNativeShare ? (
                <button type="button" className="btn-glossy" onClick={handleShareInvite}>
                  <Share2 size={15} />
                  Share invite
                </button>
              ) : (
                <button type="button" className="btn-glossy" onClick={handleCopyInvite}>
                  <Copy size={15} />
                  Copy invite link
                </button>
              )}
            </div>
            {inviteNotice && (
              <p role="status" className="universe-invite-notice">
                <Check size={14} /> {inviteNotice}
              </p>
            )}
          </div>
        )}
        {searched && !results.length && searchMeta.mode === 'partial-phone' && (
          <p>No matches. Searching by phone? Enter the full 10-digit number (or include +country code).</p>
        )}
        {searched && !results.length && searchMeta.mode === 'text' && (
          <p>No matches. Try their @username, full phone number, or ask them to complete their profile.</p>
        )}
        {results.map(person => {
          const connected = added.includes(person.id) || friends.some(friend => friend.id === person.id);
          return (
            <div className="universe-person-result" key={person.id}>
              <div>
                <strong>{displayName(person.displayName)}</strong>
                <p>{person.username ? `@${person.username}` : searchMeta.mode === 'phone' ? 'Found by phone number' : ''}</p>
              </div>
              <button className="btn-glossy" disabled={connected || !!adding} onClick={() => add(person.id)}>
                {connected ? <Check size={16} /> : <UserPlus size={16} />}
                {connected ? 'Following' : adding === person.id ? 'Following…' : 'Follow'}
              </button>
            </div>
          );
        })}
      </div>
      {error && <p role="alert" className="aura-error">{error}</p>}
    </Dialog>
  );
}
