import React, { useState } from 'react';
import { Check, Lock } from 'lucide-react';
import { db } from '../firebase';
import { collection, addDoc } from 'firebase/firestore';
import { applyPriorityChange, isValidPriority } from '../utils/priority';
import {
  ALL_LISTS_ID,
  STARTER_LISTS,
  getEffectiveListIds,
  getDefaultSelectedListIds,
  buildWishListFields,
  isPrivateWish,
  shouldWishBePrivate,
  computeWishSharedWith,
  privateWishesCollectionPath,
  persistWishListMutation
} from '../utils/lists';
import Dialog from './Dialog';
import { useAuth } from '../contexts/AuthContext';
import styles from './AddWishModal.module.css';

const AddWishModal = ({
  onClose,
  onAdded,
  initialData = null,
  allWishes = [],
  userLists = [],
  activeListId = ALL_LISTS_ID
}) => {
  const { currentUser } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const availableLists = userLists.length > 0 ? userLists : STARTER_LISTS;

  const [selectedListIds, setSelectedListIds] = useState(() => {
    if (initialData) {
      const validIds = new Set(availableLists.map(l => l.id));
      return getEffectiveListIds(initialData, availableLists).filter(id => validIds.has(id));
    }
    return getDefaultSelectedListIds(activeListId, availableLists);
  });

  const [formData, setFormData] = useState({
    name: initialData?.name || '',
    link: initialData?.link || '',
    price: initialData?.price || '',
    imageURL: initialData?.imageURL || '',
    notes: initialData?.notes || '',
    priority: isValidPriority(initialData?.priority) ? initialData.priority : ''
  });

  const handleChange = (e) => {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const toggleListSelection = (listId) => {
    setSelectedListIds(prev =>
      prev.includes(listId) ? prev.filter(id => id !== listId) : [...prev, listId]
    );
    if (error) setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!currentUser) return;

    if (availableLists.length > 0 && selectedListIds.length === 0) {
      setError('Select at least one list for this wish.');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const parsedPriority = formData.priority !== '' ? Number(formData.priority) : null;
      const listFields = buildWishListFields(selectedListIds, availableLists, {
        wasPrivate: isPrivateWish(initialData),
        ownerUid: currentUser.uid
      });
      const dataToSave = {
        name: formData.name,
        link: formData.link,
        price: formData.price,
        imageURL: formData.imageURL,
        notes: formData.notes,
        priority: parsedPriority,
        ...listFields
      };

      if (initialData && initialData.id) {
        // Edit mode (migrates between public wishes and owner privateWishes if privacy changed)
        const saved = await persistWishListMutation(db, currentUser.uid, initialData, dataToSave);

        // If priority changed, shift other items so no duplicate ranks exist
        if (parsedPriority !== (initialData.priority || null)) {
          const updatedAllWishes = allWishes.map(w =>
            w.id === initialData.id ? { ...w, collectionName: saved.collectionName, isPrivate: saved.isPrivate } : w
          );
          await applyPriorityChange(db, updatedAllWishes, initialData.id, parsedPriority);
        }
      } else {
        // Add mode
        const targetCollection = listFields.isPrivate
          ? privateWishesCollectionPath(currentUser.uid)
          : 'wishes';
        const newItem = {
          ...dataToSave,
          ownerId: currentUser.uid,
          createdAt: new Date().toISOString(),
          purchased: false
        };
        const newDocRef = await addDoc(collection(db, targetCollection), newItem);

        // If newly created item was given a priority, shift any collisions
        if (isValidPriority(parsedPriority)) {
          const augmentedWishes = [
            ...allWishes,
            { ...newItem, id: newDocRef.id, collectionName: targetCollection }
          ];
          await applyPriorityChange(db, augmentedWishes, newDocRef.id, parsedPriority);
        }
      }

      if (onAdded) onAdded();
      onClose();
      window.dispatchEvent(new CustomEvent('aura-wish-saved', {
        detail: { message: initialData ? 'Wish updated in your universe.' : 'Wish added to your universe.' }
      }));
    } catch (err) {
      console.error('Failed to save wish', err);
      setError('Your wish could not be saved. Please try again.');
    }
    setLoading(false);
  };

  return (
    <Dialog onClose={() => { if (!loading) onClose(); }} labelledBy="wish-dialog-title">
      <h2 id="wish-dialog-title" style={{ fontFamily: 'var(--font-heading)', textAlign: 'center', marginBottom: '1.5rem', color: 'var(--color-text-primary)' }}>
        {initialData ? 'Edit Wish' : 'Add a New Wish'}
      </h2>

      <p className="aura-dialog-subtitle">Give that little obsession a place in your universe.</p>
      <form onSubmit={handleSubmit} aria-busy={loading} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div>
          <label htmlFor="wish-name" style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', display: 'block', marginBottom: '4px' }}>Wish Title *</label>
          <input id="wish-name" name="name" className="input-field" required value={formData.name} onChange={handleChange} placeholder="e.g., A Book of Spells" />
        </div>

        {/* Multi-List Pill Picker */}
        <div>
          <span className={styles.fieldLabel} id="wish-lists-label">
            Lists * <span className={styles.fieldHint}>(choose one or more)</span>
          </span>
          <div className={styles.listPicker} role="group" aria-labelledby="wish-lists-label">
            {availableLists.map((list) => {
              const isSelected = selectedListIds.includes(list.id);
              return (
                <button
                  key={list.id}
                  type="button"
                  aria-pressed={isSelected}
                  className={`${styles.listPill} ${isSelected ? styles.listPillSelected : ''}`}
                  onClick={() => toggleListSelection(list.id)}
                >
                  {list.icon && <span aria-hidden="true">{list.icon}</span>}
                  <span>{list.name}</span>
                  {list.isPrivate && <Lock size={11} aria-label="Private list" style={{ opacity: 0.85 }} />}
                  {isSelected && <Check size={13} className={styles.checkIcon} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
          {shouldWishBePrivate(selectedListIds, availableLists, { wasPrivate: isPrivateWish(initialData) }) && (() => {
            const sharedCount = computeWishSharedWith(selectedListIds, availableLists, currentUser?.uid).length;
            return (
              <p style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginTop: '8px', fontSize: '0.76rem', color: 'var(--color-accent-primary)' }}>
                <Lock size={12} aria-hidden="true" />
                {sharedCount > 0
                  ? `Private wish — hidden from your public profile, visible only to you and ${sharedCount} invited ${sharedCount === 1 ? 'person' : 'people'}.`
                  : 'Only visible to you — hidden from friends and your public profile.'}
              </p>
            );
          })()}
        </div>

        <div>
          <label htmlFor="wish-priority" style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', display: 'block', marginBottom: '4px' }}>Priority Rank (optional)</label>
          <select id="wish-priority" name="priority" className="input-field" value={formData.priority} onChange={handleChange}>
            <option value="">None (Unranked - sorted by newest)</option>
            {Array.from({ length: Math.max((allWishes || []).length + 1, 5) }, (_, i) => i + 1).map(rank => (
              <option key={rank} value={rank}>
                {rank === 1 ? '👑 #1 Dream Wish' : rank === 2 ? '✨ #2 Most Wanted' : `💫 #${rank} Priority`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="wish-link" style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', display: 'block', marginBottom: '4px' }}>Link to Item (optional)</label>
          <input id="wish-link" name="link" type="url" className="input-field" value={formData.link} onChange={handleChange} placeholder="https://..." />
        </div>

        <div>
          <label htmlFor="wish-price" style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', display: 'block', marginBottom: '4px' }}>Price (optional)</label>
          <input id="wish-price" name="price" type="number" step="0.01" min="0" className="input-field" value={formData.price} onChange={handleChange} placeholder="29.99" />
        </div>

        <div>
          <label htmlFor="wish-imageURL" style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', display: 'block', marginBottom: '4px' }}>Image URL (optional)</label>
          <input id="wish-imageURL" name="imageURL" type="url" className="input-field" value={formData.imageURL} onChange={handleChange} placeholder="https://.../image.png" />
        </div>

        <div>
          <label htmlFor="wish-notes" style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', display: 'block', marginBottom: '4px' }}>Notes (optional)</label>
          <textarea id="wish-notes" name="notes" rows="3" className="input-field" value={formData.notes} onChange={handleChange} placeholder="Any details..."></textarea>
        </div>

        {error && <p role="alert" className="aura-error">{error}</p>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '1rem' }}>
          <button type="button" disabled={loading} onClick={onClose} className="pill-badge" style={{ background: 'transparent', cursor: 'pointer' }}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={loading}>{loading ? 'Making it happen…' : (initialData ? 'Save Changes' : 'Add Wish')}</button>
        </div>
      </form>
    </Dialog>
  );
};

export default AddWishModal;
