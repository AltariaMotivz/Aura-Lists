import React, { useState, useEffect, useMemo } from 'react';
import { Sparkles, X, Lock, Globe, Users, Search, Check, UserPlus } from 'lucide-react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import Dialog from './Dialog';
import { LIST_ICON_PRESETS, normalizeSharedWith } from '../utils/lists';
import { displayName } from '../utils/profile';
import { normalizePhoneNumber, looksLikePhoneInput } from '../utils/phone';
import { findUserByPhone } from '../utils/phoneLookup';
import styles from './ListFormModal.module.css';

export default function ListFormModal({
  mode = 'create', // 'create' | 'edit'
  initialList = null,
  existingLists = [],
  suggestedPeople = [],
  currentUserUid = null,
  onSubmit,
  onClose
}) {
  const [name, setName] = useState(initialList?.name || '');
  const [icon, setIcon] = useState(initialList?.icon || '');
  const [isPrivate, setIsPrivate] = useState(Boolean(initialList?.isPrivate));
  const [sharedWith, setSharedWith] = useState(() =>
    normalizeSharedWith(initialList?.sharedWith, currentUserUid)
  );
  const [extraProfiles, setExtraProfiles] = useState({});
  const [peopleQuery, setPeopleQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchTriggered, setSearchTriggered] = useState(false);
  const [searchingPeople, setSearchingPeople] = useState(false);
  const [searchHint, setSearchHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isEdit = mode === 'edit' && Boolean(initialList);

  const suggestedById = useMemo(() => {
    const map = new Map();
    for (const person of suggestedPeople) {
      if (person?.id && person.id !== currentUserUid) {
        map.set(person.id, person);
      }
    }
    return map;
  }, [suggestedPeople, currentUserUid]);

  // Fetch profile info for any already-shared UIDs that aren't in Following/Followers
  useEffect(() => {
    const missingIds = sharedWith.filter(uid => !suggestedById.has(uid) && !extraProfiles[uid]);
    if (!missingIds.length) return;

    let active = true;
    Promise.allSettled(
      missingIds.map(async (uid) => {
        const snap = await getDoc(doc(db, 'users', uid));
        return snap.exists() ? { id: snap.id, ...snap.data() } : null;
      })
    ).then((results) => {
      if (!active) return;
      const loaded = {};
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value?.id) {
          loaded[r.value.id] = r.value;
        }
      }
      if (Object.keys(loaded).length > 0) {
        setExtraProfiles(prev => ({ ...prev, ...loaded }));
      }
    });

    return () => { active = false; };
  }, [sharedWith, suggestedById, extraProfiles]);

  const getPerson = (uid) => suggestedById.get(uid) || extraProfiles[uid] || { id: uid, displayName: '' };

  const togglePerson = (person) => {
    if (!person?.id || person.id === currentUserUid) return;
    if (!suggestedById.has(person.id)) {
      setExtraProfiles(prev => ({ ...prev, [person.id]: person }));
    }
    setSharedWith(prev =>
      prev.includes(person.id)
        ? prev.filter(id => id !== person.id)
        : [...prev, person.id]
    );
  };

  const handlePeopleSearch = async () => {
    const raw = peopleQuery.trim();
    if (!raw || searchingPeople) return;

    const normalizedPhone = normalizePhoneNumber(raw);
    const isPhoneAttempt = !normalizedPhone && looksLikePhoneInput(raw);
    const term = raw.replace(/^@/, '').toLowerCase();
    if (!normalizedPhone && !term) return;

    setSearchingPeople(true);
    setSearchHint('');
    setSearchTriggered(false);
    setSearchResults([]);

    try {
      if (normalizedPhone) {
        const matched = await findUserByPhone(normalizedPhone);
        const list = matched && matched.id !== currentUserUid ? [matched] : [];
        setSearchResults(list);
        setSearchTriggered(true);
        if (!list.length) {
          setSearchHint('No account matched that phone number (or they turned off phone lookup).');
        }
      } else {
        const snap = await getDocs(
          query(collection(db, 'users'), where('searchableArray', 'array-contains', term))
        );
        const list = snap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .filter(u => u.id !== currentUserUid);
        setSearchResults(list);
        setSearchTriggered(true);
        if (!list.length && isPhoneAttempt) {
          setSearchHint('Searching by phone? Enter the full 10-digit number (or +country code).');
        }
      }
    } catch {
      setSearchHint('Could not search right now. Please try again.');
    } finally {
      setSearchingPeople(false);
    }
  };

  const filteredSuggestions = useMemo(() => {
    const q = peopleQuery.trim().replace(/^@/, '').toLowerCase();
    const base = suggestedPeople.filter(p => p?.id && p.id !== currentUserUid);
    if (!q) return base;
    return base.filter(p =>
      `${p.displayName || ''} ${p.username || ''}`.toLowerCase().includes(q)
    );
  }, [suggestedPeople, peopleQuery, currentUserUid]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a name for your list.');
      return;
    }

    const duplicate = existingLists.some(
      list =>
        list.id !== initialList?.id &&
        (list.name || '').trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setError('You already have a list with that name.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      await onSubmit({
        name: trimmed,
        icon: icon.trim(),
        isPrivate,
        sharedWith: isPrivate ? normalizeSharedWith(sharedWith, currentUserUid) : []
      });
      onClose();
    } catch {
      setError(`Could not ${isEdit ? 'update' : 'create'} this list. Please try again.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      onClose={() => { if (!busy) onClose(); }}
      labelledBy="list-form-title"
      className={styles.dialog}
    >
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <span className="aura-eyebrow">
            <Sparkles size={13} aria-hidden="true" />
            {isEdit ? 'Edit list' : 'New collection'}
          </span>
          <h2 id="list-form-title">{isEdit ? 'Edit list' : 'Create a new list'}</h2>
        </div>
        <button
          type="button"
          className="aura-icon"
          aria-label="Close list dialog"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>

      <form onSubmit={handleSubmit} aria-busy={busy} className={styles.form}>
        <div className={styles.field}>
          <label htmlFor="custom-list-name">List name *</label>
          <input
            id="custom-list-name"
            type="text"
            className="input-field"
            value={name}
            onChange={(e) => { setName(e.target.value); if (error) setError(''); }}
            placeholder="e.g., Cozy Home, Travel, Secret Ideas"
            maxLength={36}
            required
            autoFocus
          />
        </div>

        <div className={styles.field}>
          <div className={styles.iconLabelRow}>
            <label htmlFor="custom-list-icon">Icon / Emoji (optional)</label>
            {icon && (
              <button
                type="button"
                className={styles.clearIconBtn}
                onClick={() => setIcon('')}
              >
                Clear
              </button>
            )}
          </div>

          <div className={styles.iconPresets} role="group" aria-label="Preset icons">
            {LIST_ICON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`${styles.iconPresetBtn} ${icon === preset ? styles.iconPresetActive : ''}`}
                aria-pressed={icon === preset}
                onClick={() => setIcon(prev => (prev === preset ? '' : preset))}
              >
                {preset}
              </button>
            ))}
          </div>

          <input
            id="custom-list-icon"
            type="text"
            className={`input-field ${styles.customIconInput}`}
            value={icon}
            onChange={(e) => setIcon(e.target.value)}
            placeholder="Or type any emoji…"
            maxLength={6}
          />
        </div>

        <div className={styles.privacyRow}>
          <div className={styles.privacyCopy}>
            <div className={styles.privacyTitleRow}>
              {isPrivate ? (
                <Lock size={14} className={styles.privacyIcon} aria-hidden="true" />
              ) : (
                <Globe size={14} className={styles.privacyIconMuted} aria-hidden="true" />
              )}
              <strong id="list-privacy-label">Private list</strong>
            </div>
            <p id="list-privacy-desc">
              {isPrivate
                ? sharedWith.length > 0
                  ? `Hidden from your public profile. Visible only to you and ${sharedWith.length} selected ${sharedWith.length === 1 ? 'person' : 'people'}.`
                  : 'Only visible to you. Hidden from your public profile, friends, and activity feed.'
                : 'Visible to friends who view your profile or follow your wishlist.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            className="aura-switch"
            aria-checked={isPrivate}
            aria-labelledby="list-privacy-label"
            aria-describedby="list-privacy-desc"
            disabled={busy}
            onClick={() => setIsPrivate(prev => !prev)}
          >
            <span className="aura-switch-thumb" aria-hidden="true" />
          </button>
        </div>

        {isPrivate && (
          <div className={styles.sharePanel}>
            <div className={styles.shareHeader}>
              <span className={styles.shareTitle}>
                <Users size={13} aria-hidden="true" />
                Share with specific people (optional)
              </span>
              <span className={styles.shareCountPill}>
                {sharedWith.length === 0 ? 'Only you' : `${sharedWith.length} invited`}
              </span>
            </div>

            {sharedWith.length > 0 && (
              <div className={styles.selectedChips} role="list" aria-label="Invited people">
                {sharedWith.map((uid) => {
                  const person = getPerson(uid);
                  const label = displayName(person.displayName);
                  return (
                    <span key={uid} role="listitem" className={styles.personChip}>
                      <span className={styles.chipAvatar} aria-hidden="true">
                        {person.photoURL ? <img src={person.photoURL} alt="" /> : label.charAt(0)}
                      </span>
                      <span className={styles.chipName}>{label}</span>
                      <button
                        type="button"
                        className={styles.chipRemove}
                        aria-label={`Remove ${label} from this list`}
                        disabled={busy}
                        onClick={() => togglePerson(person)}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <div className={styles.peopleSearchRow}>
              <input
                type="search"
                className={`input-field ${styles.peopleSearchInput}`}
                aria-label="Filter friends or search by name, username, or phone"
                placeholder="Filter orbit or search name, @username, phone…"
                value={peopleQuery}
                onChange={(e) => {
                  setPeopleQuery(e.target.value);
                  setSearchTriggered(false);
                  setSearchResults([]);
                  setSearchHint('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handlePeopleSearch();
                  }
                }}
              />
              <button
                type="button"
                className={`btn-glossy ${styles.peopleSearchBtn}`}
                disabled={searchingPeople || !peopleQuery.trim()}
                onClick={handlePeopleSearch}
                aria-label="Search all users"
                title="Search all Aura Lists users"
              >
                <Search size={15} />
              </button>
            </div>

            {searchingPeople && <p className={styles.peopleHint}>Searching…</p>}
            {searchHint && <p className={styles.peopleHint}>{searchHint}</p>}

            {searchTriggered && searchResults.length > 0 && (
              <div className={styles.peopleSection}>
                <span className={styles.peopleSubheading}>Search results</span>
                <div className={styles.peopleList}>
                  {searchResults.map((person) => {
                    const isSelected = sharedWith.includes(person.id);
                    const label = displayName(person.displayName);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        aria-pressed={isSelected}
                        disabled={busy}
                        className={`${styles.personRow} ${isSelected ? styles.personRowSelected : ''}`}
                        onClick={() => togglePerson(person)}
                      >
                        <span className={styles.personAvatar} aria-hidden="true">
                          {person.photoURL ? <img src={person.photoURL} alt="" /> : label.charAt(0)}
                        </span>
                        <span className={styles.personMeta}>
                          <strong>{label}</strong>
                          <small>{person.username ? `@${person.username}` : 'Aura Lists member'}</small>
                        </span>
                        <span className={styles.personAction}>
                          {isSelected ? <><Check size={13} /> Invited</> : <><UserPlus size={13} /> Invite</>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {filteredSuggestions.length > 0 ? (
              <div className={styles.peopleSection}>
                <span className={styles.peopleSubheading}>Following &amp; followers</span>
                <div className={styles.peopleList}>
                  {filteredSuggestions.map((person) => {
                    const isSelected = sharedWith.includes(person.id);
                    const label = displayName(person.displayName);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        aria-pressed={isSelected}
                        disabled={busy}
                        className={`${styles.personRow} ${isSelected ? styles.personRowSelected : ''}`}
                        onClick={() => togglePerson(person)}
                      >
                        <span className={styles.personAvatar} aria-hidden="true">
                          {person.photoURL ? <img src={person.photoURL} alt="" /> : label.charAt(0)}
                        </span>
                        <span className={styles.personMeta}>
                          <strong>{label}</strong>
                          <small>
                            {person.username ? `@${person.username}` : person.relationLabel || 'In your orbit'}
                          </small>
                        </span>
                        <span className={styles.personAction}>
                          {isSelected ? <><Check size={13} /> Invited</> : <><UserPlus size={13} /> Invite</>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : !searchTriggered && (
              <p className={styles.peopleHint}>
                {peopleQuery.trim()
                  ? 'No one in your orbit matched. Press Enter or tap the search icon to search everyone.'
                  : 'Leave empty to keep this list just for you, or search by name, @username, or phone number.'}
              </p>
            )}
          </div>
        )}

        {error && <p role="alert" className="aura-error">{error}</p>}

        <div className={styles.actions}>
          <button
            type="button"
            className="btn-glossy"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn-primary"
            disabled={busy}
          >
            {busy ? 'Saving…' : isEdit ? 'Save changes' : 'Create list'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
