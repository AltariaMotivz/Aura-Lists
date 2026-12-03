import React, { useState, useEffect } from 'react';
import useWishes from '../hooks/useWishes';
import { useAuth } from '../contexts/AuthContext';
import { useOutletContext, Link } from 'react-router-dom';
import WishlistGrid from '../components/WishlistGrid';
import AddWishModal from '../components/AddWishModal';
import PrioritizeOrbitModal from '../components/PrioritizeOrbitModal';
import { ALL_LISTS_ID, wishMatchesList } from '../utils/lists';
import { Plus, Search, Sparkles, Check, Archive, Gift, Lock } from 'lucide-react';

const MyWishlist = () => {
  const { currentUser } = useAuth();
  const { activeListId = ALL_LISTS_ID, setActiveListId, userLists = [] } = useOutletContext();
  const [search, setSearch] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const { items, loading, error, retry } = useWishes([currentUser?.uid], {
    includePrivateForUid: currentUser?.uid
  });
  const [showAddModal, setShowAddModal] = useState(false);
  const [showPrioritizeModal, setShowPrioritizeModal] = useState(false);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(''), 3500);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    const handleSaved = (event) => {
      setToastMessage(event?.detail?.message || 'Wish updated in your universe.');
    };
    window.addEventListener('aura-wish-saved', handleSaved);
    return () => window.removeEventListener('aura-wish-saved', handleSaved);
  }, []);

  const activeList = activeListId !== ALL_LISTS_ID
    ? userLists.find(list => list.id === activeListId) || null
    : null;

  const activeItems = items.filter(item => !item.isArchived && item.status !== 'received');
  const archivedCount = items.filter(item => Boolean(item.isArchived || item.status === 'received')).length;

  const filteredItems = activeItems.filter(item => {
    const matchesList = wishMatchesList(item, activeListId, userLists);
    return matchesList && `${item.name || ''} ${item.notes || ''}`.toLowerCase().includes(search.toLowerCase().trim());
  });

  const headingTitle = activeList
    ? `${activeList.icon ? `${activeList.icon} ` : ''}${activeList.name}`
    : 'What lights you up?';

  const sharedCount = activeList?.isPrivate ? (activeList.sharedWith?.length || 0) : 0;

  const headingDescription = activeList
    ? activeList.isPrivate
      ? sharedCount > 0
        ? `Private list hidden from your public profile. Shared only with ${sharedCount} ${sharedCount === 1 ? 'person' : 'people'}.`
        : 'Only visible to you. Hidden from your public profile and friends.'
      : `Wishes curated on your ${activeList.name} list.`
    : 'Big dreams, little obsessions, and everything in between.';

  return (
    <div className="aura-enter" style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
      <div className="aura-wish-heading">
        <div>
          <span className="aura-eyebrow">
            {activeList?.isPrivate ? <Lock size={13} aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
            {activeList
              ? activeList.isPrivate
                ? sharedCount > 0
                  ? `Private · Shared with ${sharedCount}`
                  : 'Private list'
                : 'Your list'
              : 'Your universe'}
          </span>
          <h2>{headingTitle}</h2>
          <p>{headingDescription}</p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {activeItems.length > 0 && (
            <button className="btn-glossy" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }} onClick={() => setShowPrioritizeModal(true)}>
              <Sparkles size={16} aria-hidden="true" /> Prioritize list
            </button>
          )}
          <button className="btn-primary" onClick={() => setShowAddModal(true)}>
            <Plus size={18} aria-hidden="true" /> Add a wish
          </button>
        </div>
      </div>

      {/* View Switcher Tabs */}
      <div className="aura-filter-tabs" style={{ marginBottom: '1.25rem' }} aria-label="Wishlist views">
        <button type="button" aria-pressed={true} className="active">
          <Gift size={14} style={{ marginRight: '6px' }} />
          Active Wishes ({activeItems.length})
        </button>
        <Link to="/archive" style={{ textDecoration: 'none' }}>
          <button type="button" aria-pressed={false}>
            <Archive size={14} style={{ marginRight: '6px' }} />
            Gift Archive ({archivedCount})
          </button>
        </Link>
      </div>

      <div className="aura-list-controls">
        <label className="aura-wish-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search your wishes"
            placeholder={activeList ? `Search ${activeList.name}…` : 'Find your next obsession…'}
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
        </label>
        <div className="aura-wish-count">
          <span>{filteredItems.length}</span> {filteredItems.length === 1 ? 'possibility' : 'possibilities'}
        </div>
      </div>
      {error && <p role="alert" className="aura-error">Some wishes could not load. <button className="btn-glossy" onClick={retry}>Try again</button></p>}
      {loading ? (
        <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)' }}>Summoning your wishes...</p>
      ) : (
        filteredItems.length === 0 && activeItems.length > 0 ? (
          <div className="glass-panel aura-empty-state">
            <Sparkles size={32} aria-hidden="true" />
            <h3>{activeList && !search ? `No wishes on ${activeList.name} yet.` : 'Still out there somewhere.'}</h3>
            <p>
              {activeList && !search
                ? 'Add a new wish here, or move/copy an existing wish onto this list.'
                : 'No wishes match this search or list filter.'}
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
              {activeList && !search && (
                <button className="btn-primary" onClick={() => setShowAddModal(true)}>
                  <Plus size={16} aria-hidden="true" /> Add to {activeList.name}
                </button>
              )}
              <button className="btn-glossy" onClick={() => { setSearch(''); setActiveListId(ALL_LISTS_ID); }}>
                Show all wishes
              </button>
            </div>
          </div>
        ) : (
          <WishlistGrid
            items={filteredItems}
            isOwner={true}
            isGuest={false}
            userLists={userLists}
            activeListId={activeListId}
            onAddWish={activeItems.length === 0 ? () => setShowAddModal(true) : undefined}
          />
        )
      )}

      {showAddModal && (
        <AddWishModal
          onClose={() => setShowAddModal(false)}
          onAdded={() => setToastMessage('Wish added to your universe.')}
          allWishes={activeItems}
          userLists={userLists}
          activeListId={activeListId}
        />
      )}
      {showPrioritizeModal && <PrioritizeOrbitModal wishes={activeItems} onClose={() => setShowPrioritizeModal(false)} />}
      {toastMessage && (
        <div role="status" className="aura-success-toast">
          <Check size={18} aria-hidden="true" /> {toastMessage}
        </div>
      )}
    </div>
  );
};

export default MyWishlist;
