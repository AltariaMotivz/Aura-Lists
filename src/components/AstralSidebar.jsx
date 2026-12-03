import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation } from 'react-router-dom';
import styles from './AstralSidebar.module.css';
import {
  LayoutDashboard,
  Gift,
  Users,
  UserRound,
  Archive,
  Layers,
  Plus,
  MoreHorizontal,
  Pencil,
  Trash2,
  AlertTriangle,
  Lock
} from 'lucide-react';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import useFollowers from '../hooks/useFollowers';
import {
  ALL_LISTS_ID,
  createUserList,
  updateUserList,
  deleteUserList,
  notifyWishToast
} from '../utils/lists';
import { notifyListShared } from '../utils/social';
import ListFormModal from './ListFormModal';
import Dialog from './Dialog';

const formatDisplayName = (nameOrPhone) => {
  if (!nameOrPhone) return 'Unknown';
  const phoneRegex = /^\+?[1-9]\d{1,14}$/;
  if (phoneRegex.test(nameOrPhone)) {
    const lastFour = nameOrPhone.slice(-4);
    return `User-...${lastFour}`;
  }
  return nameOrPhone;
};

const AstralSidebar = ({
  activeListId = ALL_LISTS_ID,
  setActiveListId,
  userLists = [],
  loadingLists = false,
  friends = [],
  loadingFriends
}) => {
  const location = useLocation();
  const { currentUser, userProfile } = useAuth();
  const { followers } = useFollowers(currentUser?.uid);
  const showMyLists = location.pathname === '/my-wishlist' || location.pathname === '/archive';

  const suggestedPeople = useMemo(() => {
    const byId = new Map();
    for (const person of friends) {
      if (person?.id && person.id !== currentUser?.uid) {
        byId.set(person.id, { ...person, relationLabel: 'Following' });
      }
    }
    for (const follower of followers) {
      if (follower?.id && follower.id !== currentUser?.uid) {
        if (byId.has(follower.id)) {
          byId.set(follower.id, { ...byId.get(follower.id), relationLabel: 'Following & Follower' });
        } else {
          byId.set(follower.id, { ...follower, relationLabel: 'Follower' });
        }
      }
    }
    return [...byId.values()].sort((a, b) =>
      (a.displayName || '').toLowerCase().localeCompare((b.displayName || '').toLowerCase())
    );
  }, [friends, followers, currentUser?.uid]);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingList, setEditingList] = useState(null);
  const [deletingList, setDeletingList] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Compact per-list action menu (Rename / Delete)
  const [menuList, setMenuList] = useState(null);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const menuRef = useRef(null);
  const menuTriggerRef = useRef(null);

  const positionMenu = useCallback(() => {
    const rect = menuTriggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 164;
    let left = rect.right - width;
    if (left < 12) left = 12;
    if (left + width > window.innerWidth - 12) left = window.innerWidth - width - 12;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow < 110 ? Math.max(12, rect.top - 96) : rect.bottom + 6;
    setMenuPos({ top, left });
  }, []);

  const handleOpenListMenu = (event, list) => {
    event.stopPropagation();
    if (menuList?.id === list.id) {
      setMenuList(null);
      return;
    }
    menuTriggerRef.current = event.currentTarget;
    positionMenu();
    setMenuList(list);
  };

  useEffect(() => {
    if (!menuList) return;
    const handlePointerDown = (event) => {
      if (
        menuTriggerRef.current?.contains(event.target) ||
        menuRef.current?.contains(event.target)
      ) {
        return;
      }
      setMenuList(null);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setMenuList(null);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', positionMenu);
      window.removeEventListener('scroll', positionMenu, true);
    };
  }, [menuList, positionMenu]);

  const senderProfile = currentUser
    ? {
        uid: currentUser.uid,
        displayName: userProfile?.displayName || currentUser.displayName || '',
        username: userProfile?.username || '',
        photoURL: userProfile?.photoURL || currentUser.photoURL || ''
      }
    : null;

  const handleCreateList = async ({ name, icon, isPrivate, sharedWith }) => {
    if (!currentUser) return;
    const created = await createUserList(db, currentUser.uid, { name, icon, isPrivate, sharedWith });
    if (setActiveListId) setActiveListId(created.id);
    if (created.isPrivate && created.sharedWith?.length > 0 && senderProfile) {
      notifyListShared(senderProfile, created.sharedWith, created).catch(() => {});
    }
    const shareCount = created.sharedWith?.length || 0;
    notifyWishToast(
      created.isPrivate
        ? shareCount > 0
          ? `Created private list “${created.name}” · shared with ${shareCount}`
          : `Created private list “${created.name}”`
        : `Created list “${created.name}”`
    );
  };

  const handleEditList = async ({ name, icon, isPrivate, sharedWith }) => {
    if (!currentUser || !editingList) return;
    const visibilityChanged = Boolean(editingList.isPrivate) !== Boolean(isPrivate);
    const updated = await updateUserList(
      db,
      currentUser.uid,
      editingList,
      { name, icon, isPrivate, sharedWith },
      userLists
    );
    if (updated.newlyInvitedUids?.length > 0 && senderProfile) {
      notifyListShared(senderProfile, updated.newlyInvitedUids, updated).catch(() => {});
    }
    const shareCount = updated.sharedWith?.length || 0;
    notifyWishToast(
      visibilityChanged
        ? `“${name}” is now ${isPrivate ? (shareCount > 0 ? `private (${shareCount} invited)` : 'private') : 'visible to friends'}`
        : updated.newlyInvitedUids?.length > 0
          ? `Shared “${name}” with ${updated.newlyInvitedUids.length} ${updated.newlyInvitedUids.length === 1 ? 'person' : 'people'}`
          : `Updated list “${name}”`
    );
  };

  const handleConfirmDeleteList = async () => {
    if (!currentUser || !deletingList || deletingBusy) return;
    setDeletingBusy(true);
    setDeleteError('');
    try {
      const target = deletingList;
      await deleteUserList(db, currentUser.uid, target.id, userLists);
      if (activeListId === target.id && setActiveListId) {
        setActiveListId(ALL_LISTS_ID);
      }
      setDeletingList(null);
      notifyWishToast(`Deleted “${target.name}” — wishes kept in All Wishes`);
    } catch {
      setDeleteError('Could not delete this list. Please try again.');
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <aside className={`${styles.astralMonolith} universe-sidebar`}>

      <div className={styles.navSection}>
        <NavLink to="/" className={({ isActive }) => `${styles.navLink} ${isActive ? styles.active : ''}`} end>
          <LayoutDashboard size={18} /> Dashboard
        </NavLink>
        <NavLink to="/my-wishlist" className={({ isActive }) => `${styles.navLink} ${isActive ? styles.active : ''}`}>
          <Gift size={18} /> My Wishlist
        </NavLink>
        <NavLink to="/archive" className={({ isActive }) => `${styles.navLink} ${isActive ? styles.active : ''}`}>
          <Archive size={18} /> Gift Archive
        </NavLink>
        <NavLink to="/friends" className={({ isActive }) => `${styles.navLink} ${isActive ? styles.active : ''}`}>
          <Users size={18} /> Following
        </NavLink>
        <NavLink to="/profile" className={({ isActive }) => `${styles.navLink} ${isActive ? styles.active : ''}`}>
          <UserRound size={18} /> My Profile
        </NavLink>
      </div>

      {showMyLists && <div className={styles.divider} />}

      {showMyLists && (
        <div className={`${styles.filterSection} universe-sidebar-filters`}>
          <h3 className={styles.sectionTitle}>
            <Layers size={16} aria-hidden="true" /> My Lists
          </h3>

          <div className={styles.pillContainer} role="group" aria-label="My Lists">
            {/* Pinned All Wishes Pill */}
            <button
              type="button"
              aria-pressed={activeListId === ALL_LISTS_ID}
              className={`${styles.categoryPill} ${activeListId === ALL_LISTS_ID ? styles.activePill : ''}`}
              onClick={() => setActiveListId && setActiveListId(ALL_LISTS_ID)}
            >
              All Wishes
            </button>

            {/* User's Custom & Default Lists */}
            {loadingLists ? (
              <span className={styles.loadingPill}>Loading lists…</span>
            ) : (
              userLists.map((list) => {
                const isActive = activeListId === list.id;
                return (
                  <div
                    key={list.id}
                    className={`${styles.listPillWrap} ${isActive ? styles.listPillWrapActive : ''}`}
                  >
                    <button
                      type="button"
                      aria-pressed={isActive}
                      className={styles.listPillMain}
                      onClick={() => setActiveListId && setActiveListId(list.id)}
                    >
                      {list.icon && <span className={styles.listIcon} aria-hidden="true">{list.icon}</span>}
                      <span className={styles.listName}>{list.name}</span>
                      {list.isPrivate && (
                        <Lock
                          size={11}
                          className={styles.privateLockIcon}
                          aria-label={list.sharedWith?.length ? `Private list shared with ${list.sharedWith.length}` : 'Private list'}
                          title={
                            list.sharedWith?.length
                              ? `Private — shared with ${list.sharedWith.length} ${list.sharedWith.length === 1 ? 'person' : 'people'}`
                              : 'Private — only visible to you'
                          }
                        />
                      )}
                    </button>
                    <button
                      type="button"
                      className={styles.listMoreBtn}
                      aria-label={`Manage ${list.name} list`}
                      aria-haspopup="menu"
                      aria-expanded={menuList?.id === list.id}
                      onClick={(e) => handleOpenListMenu(e, list)}
                    >
                      <MoreHorizontal size={14} aria-hidden="true" />
                    </button>
                  </div>
                );
              })
            )}

            {/* + New List Pill */}
            <button
              type="button"
              className={styles.newListPill}
              onClick={() => setShowCreateModal(true)}
            >
              <Plus size={14} aria-hidden="true" />
              New List
            </button>
          </div>
        </div>
      )}

      <div className={styles.divider} />

      <div className={`${styles.friendsSection} universe-sidebar-friends`}>
        <h3 className={styles.sectionTitle}><Users size={16} /> Following</h3>
        {loadingFriends ? (
          <p className={styles.loadingText}>Summoning following...</p>
        ) : friends.length === 0 ? (
          <p className={styles.emptyText}>Not following anyone yet.</p>
        ) : (
          <div className={styles.friendsList}>
            {friends.map(friend => (
              <NavLink
                key={friend.id}
                to={`/friend/${friend.id}`}
                className={({ isActive }) => `${styles.friendItem} ${isActive ? styles.activeFriend : ''}`}
              >
                <div className={styles.friendAvatar}>
                  {friend.photoURL ? (
                    <img src={friend.photoURL} alt={friend.displayName} />
                  ) : (
                    <span>{formatDisplayName(friend.displayName).charAt(0)}</span>
                  )}
                </div>
                <div className={styles.friendInfo}>
                  <span className={styles.friendName}>{formatDisplayName(friend.displayName)}</span>
                  {friend.username && <span className={styles.friendHandle}>@{friend.username}</span>}
                </div>
              </NavLink>
            ))}
          </div>
        )}
      </div>

      {/* Portaled Rename / Delete List Popover */}
      {menuList &&
        createPortal(
          <div
            ref={menuRef}
            className={styles.listActionMenu}
            style={{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }}
            role="menu"
            aria-label={`Actions for ${menuList.name}`}
          >
            <button
              type="button"
              role="menuitem"
              className={styles.listActionItem}
              onClick={() => {
                const target = menuList;
                setMenuList(null);
                setEditingList(target);
              }}
            >
              <Pencil size={14} aria-hidden="true" />
              Edit list
            </button>
            <button
              type="button"
              role="menuitem"
              className={`${styles.listActionItem} ${styles.listActionDanger}`}
              onClick={() => {
                const target = menuList;
                setMenuList(null);
                setDeleteError('');
                setDeletingList(target);
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
              Delete list
            </button>
          </div>,
          document.body
        )}

      {/* Create New List Modal */}
      {showCreateModal && (
        <ListFormModal
          mode="create"
          existingLists={userLists}
          suggestedPeople={suggestedPeople}
          currentUserUid={currentUser?.uid}
          onSubmit={handleCreateList}
          onClose={() => setShowCreateModal(false)}
        />
      )}

      {/* Rename / Edit List Modal */}
      {editingList && (
        <ListFormModal
          mode="edit"
          initialList={editingList}
          existingLists={userLists}
          suggestedPeople={suggestedPeople}
          currentUserUid={currentUser?.uid}
          onSubmit={handleEditList}
          onClose={() => setEditingList(null)}
        />
      )}

      {/* Safe Delete List Confirmation Dialog */}
      {deletingList && (
        <Dialog
          onClose={() => { if (!deletingBusy) setDeletingList(null); }}
          labelledBy="delete-list-title"
          className={styles.deleteDialog}
        >
          <AlertTriangle className="universe-danger" size={38} aria-hidden="true" />
          <h2 id="delete-list-title">Delete “{deletingList.name}”?</h2>
          <p className="aura-preview-description">
            Only this list will be removed. All of your wishes will stay safe in <strong>All Wishes</strong> and any other lists they belong to.
            {deletingList.isPrivate ? ' Any wishes only on this list will remain private.' : ''}
          </p>
          <div className="universe-actions">
            <button
              type="button"
              className="btn-glossy"
              disabled={deletingBusy}
              onClick={() => setDeletingList(null)}
            >
              Keep list
            </button>
            <button
              type="button"
              className="btn-primary universe-danger"
              disabled={deletingBusy}
              onClick={handleConfirmDeleteList}
            >
              <Trash2 size={15} aria-hidden="true" />
              {deletingBusy ? 'Deleting…' : 'Delete list'}
            </button>
          </div>
          {deleteError && <p role="alert" className="aura-error">{deleteError}</p>}
        </Dialog>
      )}
    </aside>
  );
};

export default AstralSidebar;
