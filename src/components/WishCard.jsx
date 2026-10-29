import React, { useState, useId } from 'react';
import { ExternalLink, Edit2, Trash2, CheckCircle, ChevronDown, ChevronUp, AlertTriangle, Sparkles, RotateCcw, PackageCheck, ArchiveRestore } from 'lucide-react';
import { db } from '../firebase';
import { doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { getPriorityBadgeInfo, applyPriorityChange, isValidPriority } from '../utils/priority';
import AddWishModal from './AddWishModal';
import Dialog from './Dialog';
import styles from './WishCard.module.css';

const THEME_ACCENTS = {
  Birthday: { bg: '#fce7f3', text: '#be185d', icon: '🎂' },
  Wedding: { bg: '#e0e7ff', text: '#4338ca', icon: '💍' },
  Holiday: { bg: '#dcfce7', text: '#15803d', icon: '🎄' },
  Tech: { bg: '#e0f2fe', text: '#0369a1', icon: '💻' },
  Books: { bg: '#fef3c7', text: '#b45309', icon: '📚' },
  Default: { bg: '#f5f3ff', text: '#7c3aed', icon: '✨' }
};

const WishCard = ({
  item,
  isOwner,
  isGuest = false,
  onUpdate,
  onExternalClick,
  allWishes = []
}) => {
  const bodyId = useId();
  const priorityInfo = getPriorityBadgeInfo(item.priority);
  const isArchived = Boolean(item.isArchived || item.status === 'received');
  const showClaimedStatus = !isOwner && item.purchased;
  const [priorityBusy, setPriorityBusy] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [showUnclaimModal, setShowUnclaimModal] = useState(false);
  const [showReceiveModal, setShowReceiveModal] = useState(false);
  const [showUnarchiveModal, setShowUnarchiveModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);

  const handlePointerMove = event => {
    if (event.pointerType !== 'mouse' || window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.energy === 'calm') return;
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--card-x', `${(event.clientX - bounds.left) / bounds.width * 100}%`);
    event.currentTarget.style.setProperty('--card-y', `${(event.clientY - bounds.top) / bounds.height * 100}%`);
  };
  const theme = THEME_ACCENTS[item.theme] || THEME_ACCENTS.Default;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const handleStoreRedirect = () => {
    if (isGuest && !item.purchased) {
      if (onExternalClick) {
        onExternalClick(item);
      } else {
        localStorage.setItem(`clicked_${item.id}`, 'true');
      }
    }
  };

  const handleMarkPurchased = async () => {
    setBusy(true); setError('');
    try {
      const collectionName = item.collectionName || 'wishes';
      const itemRef = doc(db, collectionName, item.id);
      await updateDoc(itemRef, { purchased: true });
      setShowPurchaseModal(false);
      if (onUpdate) onUpdate();
    } catch {
      setError('Could not mark this wish as purchased. Try again.');
    } finally { setBusy(false); }
  };

  const handleUnclaim = async () => {
    setBusy(true); setError('');
    try {
      const collectionName = item.collectionName || 'wishes';
      const itemRef = doc(db, collectionName, item.id);
      await updateDoc(itemRef, {
        purchased: false,
        claimedBy: null,
        claimedByName: null,
        claimedAt: null
      });
      setShowUnclaimModal(false);
      if (onUpdate) onUpdate();
    } catch {
      setError('Could not unclaim this wish. Try again.');
    } finally { setBusy(false); }
  };

  const handleMarkReceived = async () => {
    setBusy(true); setError('');
    try {
      const collectionName = item.collectionName || 'wishes';
      const itemRef = doc(db, collectionName, item.id);
      if (isValidPriority(item.priority)) {
        await applyPriorityChange(db, allWishes, item.id, null);
      }
      await updateDoc(itemRef, {
        isArchived: true,
        status: 'received',
        receivedAt: new Date().toISOString()
      });
      setShowReceiveModal(false);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('aura-wish-saved'));
      }
      if (onUpdate) onUpdate();
    } catch {
      setError('Could not mark this wish as received. Try again.');
    } finally { setBusy(false); }
  };

  const handleUnarchive = async () => {
    setBusy(true); setError('');
    try {
      const collectionName = item.collectionName || 'wishes';
      const itemRef = doc(db, collectionName, item.id);
      await updateDoc(itemRef, {
        isArchived: false,
        status: 'active',
        unarchivedAt: new Date().toISOString()
      });
      setShowUnarchiveModal(false);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('aura-wish-saved'));
      }
      if (onUpdate) onUpdate();
    } catch {
      setError('Could not unarchive this wish. Try again.');
    } finally { setBusy(false); }
  };

  const handleDelete = async () => {
    setBusy(true); setError('');
    try {
      const collectionName = item.collectionName || 'wishes';
      await deleteDoc(doc(db, collectionName, item.id));
      setShowDeleteModal(false);
      if (onUpdate) onUpdate();
    } catch {
      setError('Could not delete this wish. Try again.');
    } finally { setBusy(false); }
  };

  const tierClass = priorityInfo?.tier === 'crown'
    ? styles.crownCard
    : priorityInfo?.tier === 'radiant'
    ? styles.radiantCard
    : priorityInfo?.tier === 'harmonic'
    ? styles.harmonicCard
    : '';

  const handlePrioritySelect = async (e) => {
    const raw = e.target.value;
    const newRank = raw === '' ? null : Number(raw);
    setPriorityBusy(true);
    try {
      await applyPriorityChange(db, allWishes, item.id, newRank);
      if (onUpdate) onUpdate();
    } catch (err) {
      console.error('Failed to change priority', err);
    } finally {
      setPriorityBusy(false);
    }
  };

  return (
    <div onPointerMove={handlePointerMove} data-expanded={isExpanded} className={`aura-enter ${styles.accordionCard} ${tierClass} ${showClaimedStatus && !isArchived ? styles.isClaimed : ''} ${isArchived ? styles.isArchived : ''}`} style={{
      opacity: isArchived ? 0.95 : (showClaimedStatus ? 0.6 : 1),
    }}>

      {/* Accordion Header (Always Visible) */}
      <div
        className={styles.accordionHeader}
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        aria-controls={isExpanded ? bodyId : undefined}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIsExpanded(value => !value); }
        }}
        onClick={() => setIsExpanded(value => !value)}
        style={{
          display: 'flex', alignItems: 'center', padding: '1.5rem', cursor: 'pointer',
          gap: '1.5rem', borderBottom: isExpanded ? '1px solid var(--color-glass-border)' : 'none'
        }}
      >
        <span className={styles.wishIcon} style={{ fontSize: '2.5rem', filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.5))' }}>
          {theme.icon}
        </span>

        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase' }}>
              {item.theme || 'Wish'}
            </span>
            {!isArchived && priorityInfo && (
              <span className={`${styles.priorityBadge} ${styles[priorityInfo.className] || ''}`}>
                <span>{priorityInfo.icon}</span>
                <span>{priorityInfo.fullLabel}</span>
              </span>
            )}
            {isArchived ? (
              <span className={`pill-badge ${styles.receivedBadge}`} style={{ fontSize: '0.75rem', padding: '2px 8px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <PackageCheck size={12} /> Received
              </span>
            ) : showClaimedStatus ? (
              <span className="pill-badge" style={{ background: 'rgba(255,255,255,0.08)', color: 'var(--color-text-secondary)', fontSize: '0.75rem', padding: '2px 8px', display: 'inline-flex', alignItems: 'center' }}>
                <CheckCircle size={12} style={{ marginRight: '4px' }} /> Claimed
              </span>
            ) : null}
          </div>
          <h3 className="chromatic-text" style={{ fontSize: '1.4rem', margin: 0, lineHeight: 1.2, overflowWrap: 'anywhere' }}>{item.name}</h3>
        </div>

        {item.price && (
          <div style={{ fontWeight: '700', fontSize: '1.3rem', color: 'var(--color-text-primary)' }}>
            ${Number(item.price).toFixed(2)}
          </div>
        )}

        <div style={{ color: 'var(--color-text-secondary)', marginLeft: '1rem', display: 'flex', alignItems: 'center' }}>
          {isExpanded ? <ChevronUp size={24} /> : <ChevronDown size={24} />}
        </div>
      </div>

      {/* Accordion Body (Expanded) */}
      {isExpanded && (
        <div id={bodyId} className={styles.accordionBody} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem', background: 'var(--field-bg)' }}>

          {item.imageURL && <img className={styles.wishImage} src={item.imageURL} alt={item.name} loading="lazy" onError={event => { event.currentTarget.hidden = true; }} />}
          {item.notes && (
            <p style={{ fontSize: '1rem', color: 'var(--color-text-secondary)', lineHeight: '1.6', margin: 0, padding: '1rem', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-sm)' }}>
              {item.notes}
            </p>
          )}

          {isArchived && item.receivedAt && (
            <div className={styles.receivedDatePill}>
              <Sparkles size={13} aria-hidden="true" /> Received on {new Date(item.receivedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
            </div>
          )}

          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
            {isArchived ? (
              isOwner && (
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap', marginLeft: 'auto' }}>
                  <button
                    type="button"
                    className="btn-glossy"
                    onClick={() => { setError(''); setShowUnarchiveModal(true); }}
                    style={{ fontSize: '0.85rem', padding: '7px 14px', display: 'inline-flex', alignItems: 'center', gap: '6px', borderColor: 'rgba(52, 211, 153, 0.4)' }}
                  >
                    <ArchiveRestore size={16} color="#34d399" aria-hidden="true" /> Unarchive to Wishlist
                  </button>
                  <button
                    type="button"
                    className="pill-badge aura-action"
                    aria-label={`Delete ${item.name}`}
                    onClick={() => { setError(''); setShowDeleteModal(true); }}
                    style={{ padding: '8px', cursor: 'pointer', color: 'var(--color-danger)', borderColor: 'rgba(239, 68, 68, 0.3)' }}
                  >
                    <Trash2 size={16} aria-hidden="true" /> Delete
                  </button>
                </div>
              )
            ) : (
              <>
                {showClaimedStatus ? (
                  <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="pill-badge" style={{ background: 'rgba(255,255,255,0.1)', color: 'var(--color-text-secondary)', border: '1px solid rgba(255,255,255,0.1)' }}>
                      <CheckCircle size={16} style={{ marginRight: '6px' }} /> Claimed
                    </span>
                    {item.link && (
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-glossy"
                        style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                      >
                        Visit Store <ExternalLink size={16} />
                      </a>
                    )}
                    {isGuest && (
                      <button
                        type="button"
                        className="btn-glossy"
                        onClick={() => { setError(''); setShowUnclaimModal(true); }}
                        style={{ fontSize: '0.8rem', padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                      >
                        <RotateCcw size={14} /> Unclaim wish
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {item.link && (
                      <a
                        href={item.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={handleStoreRedirect}
                        className="btn-glossy"
                        style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                      >
                        Visit Store <ExternalLink size={16} />
                      </a>
                    )}

                    {isGuest && (
                      <button
                        className="btn-primary"
                        onClick={() => {setError('');setShowPurchaseModal(true);}}
                      >
                        Mark Bought
                      </button>
                    )}
                  </>
                )}

                {/* Owner Actions */}
                {isOwner && (
                  <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap', marginLeft: 'auto' }}>
                    <div className={styles.priorityControlGroup}>
                      <label htmlFor={`priority-rank-${item.id}`} className={styles.priorityControlLabel}>
                        <Sparkles size={13} aria-hidden="true" /> Priority:
                      </label>
                      <select
                        id={`priority-rank-${item.id}`}
                        className={styles.prioritySelect}
                        value={isValidPriority(item.priority) ? item.priority : ''}
                        disabled={priorityBusy}
                        onChange={handlePrioritySelect}
                        aria-label={`Priority rank for ${item.name}`}
                      >
                        <option value="">None</option>
                        {Array.from({ length: Math.max(allWishes.length, 5) }, (_, i) => i + 1).map(rank => (
                          <option key={rank} value={rank}>
                            {rank === 1 ? '👑 #1 Dream' : rank === 2 ? '✨ #2 Most Wanted' : `💫 #${rank}`}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      className="pill-badge aura-action"
                      aria-label={`Mark ${item.name} as received`}
                      onClick={() => { setError(''); setShowReceiveModal(true); }}
                      style={{
                        padding: '7px 12px',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        background: 'rgba(52, 211, 153, 0.12)',
                        borderColor: 'rgba(52, 211, 153, 0.35)',
                        color: 'var(--color-text-primary)'
                      }}
                    >
                      <PackageCheck size={15} color="#34d399" aria-hidden="true" /> Mark as Received
                    </button>

                    <button className="pill-badge aura-action" aria-label={`Edit ${item.name}`} onClick={() => setShowEditModal(true)} style={{ padding: '8px', cursor: 'pointer' }}><Edit2 size={16} aria-hidden="true" /> Edit</button>
                    <button className="pill-badge aura-action" aria-label={`Delete ${item.name}`} onClick={() => {setError('');setShowDeleteModal(true);}} style={{ padding: '8px', cursor: 'pointer', color: 'var(--color-danger)', borderColor: 'rgba(239, 68, 68, 0.3)' }}><Trash2 size={16} aria-hidden="true" /> Delete</button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {showPurchaseModal && <Dialog onClose={()=>{if(!busy)setShowPurchaseModal(false);}} labelledBy={`${bodyId}-purchase`}><CheckCircle className="universe-confirm-icon" size={40} /><h2 id={`${bodyId}-purchase`}>A wish, fulfilled.</h2><p className="aura-preview-description">Bought “{item.name}”? Mark it as purchased so other friends know it’s covered.</p><div className="universe-actions"><button className="btn-primary" disabled={busy} onClick={handleMarkPurchased}>{busy?'Saving…':'Yes, I bought it'}</button><button className="btn-glossy" disabled={busy} onClick={()=>setShowPurchaseModal(false)}>Just looking</button></div>{error && <p role="alert" className="aura-error">{error}</p>}</Dialog>}
      {showUnclaimModal && <Dialog onClose={()=>{if(!busy)setShowUnclaimModal(false);}} labelledBy={`${bodyId}-unclaim`}><RotateCcw className="universe-confirm-icon" size={38} color="var(--color-accent-primary)" /><h2 id={`${bodyId}-unclaim`}>Unclaim this wish?</h2><p className="aura-preview-description">Mark “{item.name}” as available again so other friends know it’s still open to be gifted.</p><div className="universe-actions"><button className="btn-primary" disabled={busy} onClick={handleUnclaim}>{busy?'Restoring…':'Yes, mark available'}</button><button className="btn-glossy" disabled={busy} onClick={()=>setShowUnclaimModal(false)}>Keep claimed</button></div>{error && <p role="alert" className="aura-error">{error}</p>}</Dialog>}
      {showReceiveModal && <Dialog onClose={()=>{if(!busy)setShowReceiveModal(false);}} labelledBy={`${bodyId}-receive`}><PackageCheck className="universe-confirm-icon" size={42} color="#34d399" /><h2 id={`${bodyId}-receive`}>Gift received!</h2><p className="aura-preview-description">Hold onto the joy! Moving “{item.name}” to your Gift Archive keeps your active wishlist fresh while preserving your cherished memories.</p><div className="universe-actions"><button className="btn-primary" disabled={busy} onClick={handleMarkReceived} style={{ background: 'linear-gradient(135deg, #10b981, #059669)', borderColor: '#34d399' }}>{busy?'Archiving…':'Move to Archive'}</button><button className="btn-glossy" disabled={busy} onClick={()=>setShowReceiveModal(false)}>Keep on wishlist</button></div>{error && <p role="alert" className="aura-error">{error}</p>}</Dialog>}
      {showUnarchiveModal && <Dialog onClose={()=>{if(!busy)setShowUnarchiveModal(false);}} labelledBy={`${bodyId}-unarchive`}><ArchiveRestore className="universe-confirm-icon" size={42} color="var(--color-accent-primary)" /><h2 id={`${bodyId}-unarchive`}>Return to active wishlist?</h2><p className="aura-preview-description">“{item.name}” will be restored to your active wishlist so your friends can see it again in your orbit.</p><div className="universe-actions"><button className="btn-primary" disabled={busy} onClick={handleUnarchive}>{busy?'Restoring…':'Yes, unarchive'}</button><button className="btn-glossy" disabled={busy} onClick={()=>setShowUnarchiveModal(false)}>Keep archived</button></div>{error && <p role="alert" className="aura-error">{error}</p>}</Dialog>}
      {showDeleteModal && <Dialog onClose={()=>{if(!busy)setShowDeleteModal(false);}} labelledBy={`${bodyId}-delete`}><AlertTriangle className="universe-danger" size={40} /><h2 id={`${bodyId}-delete`}>Let this wish go?</h2><p className="aura-preview-description">“{item.name}” will be permanently deleted. This cannot be undone.</p><div className="universe-actions"><button className="btn-glossy" disabled={busy} onClick={()=>setShowDeleteModal(false)}>Keep my wish</button><button className="btn-primary universe-danger" disabled={busy} onClick={handleDelete}>{busy?'Deleting…':'Delete wish'}</button></div>{error && <p role="alert" className="aura-error">{error}</p>}</Dialog>}

      {/* Edit Modal (renders globally) */}
      {showEditModal && (
        <AddWishModal
          onClose={() => setShowEditModal(false)}
          onAdded={() => {
            setShowEditModal(false);
            if (onUpdate) onUpdate();
          }}
          initialData={item}
          allWishes={allWishes}
        />
      )}

    </div>
  );
};

export default WishCard;
