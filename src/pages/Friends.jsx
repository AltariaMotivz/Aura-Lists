import React, { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Users, Sparkles, UserPlus, Check, ChevronRight, Search, UserX } from 'lucide-react';
import { PageHeading, EmptyScene, FriendDirectory } from '../components/UniverseScene';
import FindFriendDialog from '../components/FindFriendDialog';
import SkeletonGrid from '../components/SkeletonGrid';
import Dialog from '../components/Dialog';
import { useAuth } from '../contexts/AuthContext';
import useFollowers from '../hooks/useFollowers';
import { displayName } from '../utils/profile';
import { followUser, removeFollower } from '../utils/social';

export default function Friends() {
  const { currentUser } = useAuth();
  const { friends = [], loadingFriends } = useOutletContext();
  const { followers = [], loadingFollowers } = useFollowers(currentUser?.uid);

  const [activeTab, setActiveTab] = useState('following'); // 'following' | 'followers'
  const [search, setSearch] = useState('');
  const [finding, setFinding] = useState(false);
  const [followingBackId, setFollowingBackId] = useState(null);
  const [followBackError, setFollowBackError] = useState('');
  const [pendingRemoval, setPendingRemoval] = useState(null); // follower object awaiting confirmation
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');

  const closeRemoveDialog = () => {
    if (removing) return;
    setPendingRemoval(null);
    setRemoveError('');
  };

  const handleConfirmRemove = async () => {
    if (!currentUser || !pendingRemoval) return;
    setRemoving(true);
    setRemoveError('');
    try {
      // useFollowers' onSnapshot listener drops them from the list and count instantly.
      await removeFollower(currentUser.uid, pendingRemoval.id);
      setPendingRemoval(null);
    } catch {
      setRemoveError('Could not remove this follower. Please try again.');
    } finally {
      setRemoving(false);
    }
  };

  const handleFollowBack = async (followerId) => {
    if (!currentUser || followingBackId) return;
    setFollowingBackId(followerId);
    setFollowBackError('');
    try {
      await followUser(currentUser, followerId);
    } catch {
      setFollowBackError('Could not follow back. Please try again.');
    } finally {
      setFollowingBackId(null);
    }
  };

  const filteredFollowers = followers.filter(follower =>
    `${follower.displayName || ''} ${follower.username || ''}`.toLowerCase().includes(search.toLowerCase().trim())
  );

  return (
    <div className="aura-enter universe-page">
      <PageHeading
        eyebrow="Your constellation"
        title="Social Orbit"
        description="Keep your favorite people close, explore their wishes, and see who follows your universe."
      >
        <button className="btn-primary" onClick={() => setFinding(true)}>
          <UserPlus size={18} />
          Find people
        </button>
      </PageHeading>

      {/* Tabs: Following vs Followers */}
      <div
        className="aura-filter-tabs"
        role="tablist"
        aria-label="Social connections"
        style={{ marginBottom: '1.75rem', display: 'flex', gap: '8px', width: '100%' }}
      >
        <button
          role="tab"
          aria-selected={activeTab === 'following'}
          aria-pressed={activeTab === 'following'}
          style={{ flex: '1 1 0', minWidth: '0', justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          onClick={() => {
            setActiveTab('following');
            setSearch('');
          }}
        >
          <Users size={16} />
          Following ({friends.length})
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'followers'}
          aria-pressed={activeTab === 'followers'}
          style={{ flex: '1 1 0', minWidth: '0', justifyContent: 'center', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          onClick={() => {
            setActiveTab('followers');
            setSearch('');
          }}
        >
          <Sparkles size={16} />
          Followers ({followers.length})
        </button>
      </div>

      {followBackError && (
        <p role="alert" className="aura-error" style={{ marginBottom: '1rem' }}>
          {followBackError}
        </p>
      )}

      {/* Content based on active tab */}
      {activeTab === 'following' ? (
        loadingFriends ? (
          <SkeletonGrid count={3} />
        ) : (
          <FriendDirectory
            friends={friends}
            search={search}
            onSearch={setSearch}
          />
        )
      ) : (
        loadingFollowers ? (
          <SkeletonGrid count={3} />
        ) : (
          <>
            <label className="aura-wish-search universe-directory-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                aria-label="Search your followers"
                placeholder="Find someone following you…"
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </label>

            <div className="universe-friends-grid">
              {filteredFollowers.map(follower => {
                const isFollowingBack = friends.some(friend => friend.id === follower.id);
                return (
                  <div className="universe-friend-card universe-follower-card" key={follower.id}>
                    <Link
                      to={`/friend/${follower.id}`}
                      className="universe-follower-identity"
                      aria-label={`View ${displayName(follower.displayName)}'s wishlist`}
                    >
                      <span className="universe-avatar">
                        {follower.photoURL ? (
                          <img src={follower.photoURL} alt="" />
                        ) : (
                          displayName(follower.displayName).charAt(0)
                        )}
                      </span>
                      <div className="universe-follower-meta">
                        <h3>{displayName(follower.displayName)}</h3>
                        <p>{follower.username ? `@${follower.username}` : 'Follower'}</p>
                      </div>
                      <span className="universe-follower-arrow" aria-hidden="true">
                        <ChevronRight size={20} />
                      </span>
                    </Link>

                    <div className="universe-follower-actions">
                      <div className="universe-follower-status">
                        {isFollowingBack ? (
                          <span className="pill-badge universe-following-badge">
                            <Check size={13} aria-hidden="true" />
                            <span>Following</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn-glossy universe-follow-back-btn"
                            onClick={() => handleFollowBack(follower.id)}
                            disabled={followingBackId === follower.id}
                          >
                            {followingBackId === follower.id ? (
                              'Following…'
                            ) : (
                              <>
                                <UserPlus size={14} aria-hidden="true" />
                                <span>Follow back</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        className="aura-remove-follower"
                        aria-label={`Remove ${displayName(follower.displayName)} from your followers`}
                        onClick={() => { setRemoveError(''); setPendingRemoval(follower); }}
                      >
                        <UserX size={14} aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {filteredFollowers.length === 0 && (
              <EmptyScene
                title={followers.length ? 'No followers match your search.' : 'No followers yet.'}
                description={
                  followers.length
                    ? 'Try searching by another name or @username.'
                    : 'Share your list link with friends so they can enter your orbit and follow your wishes.'
                }
              />
            )}
          </>
        )
      )}

      {finding && (
        <FindFriendDialog
          friends={friends}
          onClose={() => setFinding(false)}
        />
      )}

      {pendingRemoval && (
        <Dialog onClose={closeRemoveDialog} labelledBy="remove-follower-title" className="aura-remove-follower-dialog">
          <span className="universe-avatar aura-remove-follower-avatar" aria-hidden="true">
            {pendingRemoval.photoURL ? (
              <img src={pendingRemoval.photoURL} alt="" />
            ) : (
              displayName(pendingRemoval.displayName).charAt(0)
            )}
          </span>
          <h2 id="remove-follower-title">
            Remove {displayName(pendingRemoval.displayName)} from your followers?
          </h2>
          <p className="aura-preview-description">
            They won’t be notified. They’ll stop following your list, and can follow you again later.
          </p>
          <div className="universe-actions">
            <button type="button" className="btn-glossy" onClick={closeRemoveDialog} disabled={removing}>
              Keep follower
            </button>
            <button type="button" className="btn-primary universe-danger" onClick={handleConfirmRemove} disabled={removing}>
              <UserX size={16} aria-hidden="true" />
              {removing ? 'Removing…' : 'Remove'}
            </button>
          </div>
          {removeError && <p role="alert" className="aura-error">{removeError}</p>}
        </Dialog>
      )}
    </div>
  );
}

