import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { FolderInput, CopyPlus, ArrowRightLeft, Check, Lock } from 'lucide-react';
import { db } from '../firebase';
import {
  ALL_LISTS_ID,
  getEffectiveListIds,
  moveWishToList,
  copyWishToLists,
  notifyWishToast
} from '../utils/lists';
import styles from './WishListPopover.module.css';

export default function WishListPopover({
  item,
  userLists = [],
  activeListId = ALL_LISTS_ID,
  onUpdate
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState('move'); // 'move' | 'copy'
  const [copySelectedIds, setCopySelectedIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [posStyle, setPosStyle] = useState({});
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);

  const currentListIds = getEffectiveListIds(item, userLists);
  const activeList = activeListId !== ALL_LISTS_ID
    ? userLists.find(l => l.id === activeListId)
    : null;

  const computePosition = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(296, window.innerWidth - 24);
    const estimatedHeight = 320;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight;

    let left = rect.right - width;
    if (left < 12) left = 12;
    if (left + width > window.innerWidth - 12) {
      left = window.innerWidth - width - 12;
    }

    if (openUpward) {
      setPosStyle({
        bottom: `${window.innerHeight - rect.top + 8}px`,
        left: `${left}px`,
        width: `${width}px`,
        transformOrigin: 'bottom right'
      });
    } else {
      setPosStyle({
        top: `${rect.bottom + 8}px`,
        left: `${left}px`,
        width: `${width}px`,
        transformOrigin: 'top right'
      });
    }
  }, []);

  const handleToggle = () => {
    if (!isOpen) {
      computePosition();
      setMode('move');
      setCopySelectedIds([]);
      setError('');
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event) => {
      if (
        triggerRef.current?.contains(event.target) ||
        popoverRef.current?.contains(event.target)
      ) {
        return;
      }
      setIsOpen(false);
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', computePosition);
    window.addEventListener('scroll', computePosition, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', computePosition);
      window.removeEventListener('scroll', computePosition, true);
    };
  }, [isOpen, computePosition]);

  const handleMove = async (targetList) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await moveWishToList(db, item, activeListId, targetList.id, userLists);
      setIsOpen(false);
      notifyWishToast(`Moved to ${targetList.name}`);
      if (onUpdate) onUpdate();
    } catch {
      setError('Could not move this wish. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const toggleCopyTarget = (listId) => {
    setCopySelectedIds(prev =>
      prev.includes(listId) ? prev.filter(id => id !== listId) : [...prev, listId]
    );
  };

  const handleCopyConfirm = async () => {
    if (busy || copySelectedIds.length === 0) return;
    setBusy(true);
    setError('');
    try {
      await copyWishToLists(db, item, copySelectedIds, userLists);
      const addedNames = userLists
        .filter(l => copySelectedIds.includes(l.id))
        .map(l => l.name);
      const summary = addedNames.length === 1
        ? addedNames[0]
        : addedNames.length === 2
          ? `${addedNames[0]} & ${addedNames[1]}`
          : `${addedNames.length} lists`;
      setIsOpen(false);
      notifyWishToast(`Added to ${summary}`);
      if (onUpdate) onUpdate();
    } catch {
      setError('Could not add this wish to the selected lists.');
    } finally {
      setBusy(false);
    }
  };

  const availableToCopy = userLists.filter(list => !currentListIds.includes(list.id));

  if (!userLists.length) return null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`pill-badge aura-action ${styles.triggerButton} ${isOpen ? styles.triggerOpen : ''}`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={`Move or copy ${item.name} to another list`}
        onClick={handleToggle}
      >
        <FolderInput size={15} aria-hidden="true" />
        <span>Lists</span>
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={popoverRef}
            className={styles.popover}
            style={posStyle}
            role="dialog"
            aria-label={`Manage lists for ${item.name}`}
          >
            {/* Mode Switcher */}
            <div className={styles.modeTabs} role="tablist" aria-label="List action">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'move'}
                className={`${styles.modeTab} ${mode === 'move' ? styles.modeTabActive : ''}`}
                onClick={() => { setMode('move'); setError(''); }}
              >
                <ArrowRightLeft size={13} aria-hidden="true" />
                Move
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'copy'}
                className={`${styles.modeTab} ${mode === 'copy' ? styles.modeTabActive : ''}`}
                onClick={() => { setMode('copy'); setError(''); }}
              >
                <CopyPlus size={13} aria-hidden="true" />
                Copy to list
              </button>
            </div>

            {mode === 'move' ? (
              <div className={styles.panel}>
                <p className={styles.caption}>
                  {activeList
                    ? `Move out of ${activeList.name} into:`
                    : 'Move this wish to a single list:'}
                </p>
                <div className={styles.listOptions}>
                  {userLists.map((list) => {
                    const isSameCurrent = activeList
                      ? list.id === activeList.id
                      : currentListIds.length === 1 && currentListIds[0] === list.id;
                    return (
                      <button
                        key={list.id}
                        type="button"
                        disabled={busy || isSameCurrent}
                        className={`${styles.listRow} ${isSameCurrent ? styles.listRowCurrent : ''}`}
                        onClick={() => handleMove(list)}
                      >
                        <span className={styles.listRowLeft}>
                          {list.icon && <span aria-hidden="true">{list.icon}</span>}
                          <span className={styles.listRowName}>{list.name}</span>
                          {list.isPrivate && <Lock size={11} aria-label="Private" style={{ opacity: 0.75, flexShrink: 0 }} />}
                        </span>
                        {isSameCurrent && <span className={styles.statusPill}>Current</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className={styles.panel}>
                <p className={styles.caption}>
                  Also show this wish on additional lists:
                </p>
                {availableToCopy.length === 0 ? (
                  <p className={styles.emptyNote}>
                    This wish is already on all of your lists.
                  </p>
                ) : (
                  <>
                    <div className={styles.listOptions}>
                      {userLists.map((list) => {
                        const alreadyOn = currentListIds.includes(list.id);
                        const isChecked = alreadyOn || copySelectedIds.includes(list.id);
                        return (
                          <button
                            key={list.id}
                            type="button"
                            disabled={busy || alreadyOn}
                            aria-pressed={isChecked}
                            className={`${styles.listRow} ${alreadyOn ? styles.listRowCurrent : isChecked ? styles.listRowSelected : ''}`}
                            onClick={() => toggleCopyTarget(list.id)}
                          >
                            <span className={styles.listRowLeft}>
                              <span
                                className={`${styles.checkbox} ${isChecked ? styles.checkboxChecked : ''}`}
                                aria-hidden="true"
                              >
                                {isChecked && <Check size={11} />}
                              </span>
                              {list.icon && <span aria-hidden="true">{list.icon}</span>}
                              <span className={styles.listRowName}>{list.name}</span>
                              {list.isPrivate && <Lock size={11} aria-label="Private" style={{ opacity: 0.75, flexShrink: 0 }} />}
                            </span>
                            {alreadyOn && <span className={styles.statusPill}>On list</span>}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      className={`btn-primary ${styles.confirmBtn}`}
                      disabled={busy || copySelectedIds.length === 0}
                      onClick={handleCopyConfirm}
                    >
                      {busy
                        ? 'Adding…'
                        : copySelectedIds.length > 0
                          ? `Add to ${copySelectedIds.length} ${copySelectedIds.length === 1 ? 'list' : 'lists'}`
                          : 'Select lists to add'}
                    </button>
                  </>
                )}
              </div>
            )}

            {error && <p role="alert" className={`aura-error ${styles.error}`}>{error}</p>}
          </div>,
          document.body
        )}
    </>
  );
}
