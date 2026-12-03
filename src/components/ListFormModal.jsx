import React, { useState } from 'react';
import { Sparkles, X, Lock, Globe } from 'lucide-react';
import Dialog from './Dialog';
import { LIST_ICON_PRESETS } from '../utils/lists';
import styles from './ListFormModal.module.css';

export default function ListFormModal({
  mode = 'create', // 'create' | 'edit'
  initialList = null,
  existingLists = [],
  onSubmit,
  onClose
}) {
  const [name, setName] = useState(initialList?.name || '');
  const [icon, setIcon] = useState(initialList?.icon || '');
  const [isPrivate, setIsPrivate] = useState(Boolean(initialList?.isPrivate));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isEdit = mode === 'edit' && Boolean(initialList);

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
      await onSubmit({ name: trimmed, icon: icon.trim(), isPrivate });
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
                ? 'Only visible to you. Hidden from your public profile, friends, and activity feed.'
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
