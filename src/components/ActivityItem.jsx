import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import styles from './ActivityItem.module.css';
import { wishTime } from '../utils/wishSubscriptions';
import { formatActivityListBadge, isPrivateWish, resolveWishLists } from '../utils/lists';

const ActivityItem = ({ item, friend, ownerLists = [], onSelect }) => {
  const navigate = useNavigate();
  const isPrivate = isPrivateWish(item);
  const matchedLists = resolveWishLists(item, ownerLists);
  const primaryPrivateList = isPrivate ? matchedLists.find(list => list.isPrivate) : null;

  const open = () => {
    if (onSelect) {
      onSelect();
      return;
    }
    const targetUrl = primaryPrivateList
      ? `/friend/${friend.id}?list=${encodeURIComponent(primaryPrivateList.id)}`
      : `/friend/${friend.id}`;
    navigate(targetUrl);
  };

  const formatDisplayName = (name) => {
    if (!name) return 'Someone';
    const phoneRegex = /^\+?[1-9]\d{1,14}$/;
    if (phoneRegex.test(name)) return `User-...${name.slice(-4)}`;
    return name;
  };

  const getTimeAgo = (dateString) => {
    const now = new Date();
    const date = new Date(wishTime(dateString));
    if (!date.getTime()) return 'Just added';
    const seconds = Math.max(0, Math.floor((now - date) / 1000));

    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  const listBadge = formatActivityListBadge(item, ownerLists, { allowPrivate: isPrivate });

  return (
    <div
      className={`${styles.activityRow} ${isPrivate ? styles.privateActivityRow : ''} aura-enter`}
      role="link"
      tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } }}
      onClick={open}
    >
      <div className={styles.avatar}>
        {friend?.photoURL ? (
          <img src={friend.photoURL} alt={formatDisplayName(friend.displayName)} />
        ) : (
          <span>{formatDisplayName(friend?.displayName).charAt(0)}</span>
        )}
      </div>

      <div className={styles.content}>
        <p className={styles.actionText}>
          <span className={styles.friendName}>{formatDisplayName(friend?.displayName)}</span>{' '}
          {isPrivate ? 'added to a private list:' : 'added a new wish:'}{' '}
          <span className={styles.itemName}>{item.name}</span>
        </p>

        <div className={styles.metaRow}>
          {isPrivate ? (
            <>
              <span className={styles.privateTag}>
                <Lock size={10} aria-hidden="true" />
                Private{listBadge ? ` · ${listBadge}` : ' list'}
              </span>
              <span className={styles.sharedBadge}>Shared with you</span>
            </>
          ) : (
            listBadge && <span className={styles.themeTag}>{listBadge}</span>
          )}
          <span className={styles.timeAgo}>{getTimeAgo(item.createdAt)}</span>
        </div>
      </div>
    </div>
  );
};

export default ActivityItem;
