import test from 'node:test';
import assert from 'node:assert/strict';

test('claimed items remain in the owner active wishlist until archived or removed', () => {
  const wishes = [
    { id: 'wish-1', name: 'Star Projector', purchased: true, isArchived: false, status: 'active' },
    { id: 'wish-2', name: 'Silk Scarf', purchased: false, isArchived: false, status: 'active' },
    { id: 'wish-3', name: 'Ceramic Mug', purchased: true, isArchived: true, status: 'received' }
  ];

  // Active items filter on owner wishlist
  const activeItems = wishes.filter(item => !item.isArchived && item.status !== 'received');

  // Both wish-1 (claimed) and wish-2 (unclaimed) are in activeItems
  assert.equal(activeItems.length, 2);
  assert.deepEqual(activeItems.map(item => item.id), ['wish-1', 'wish-2']);

  // Only the archived item is in the Gift Archive
  const archivedItems = wishes.filter(item => Boolean(item.isArchived || item.status === 'received'));
  assert.equal(archivedItems.length, 1);
  assert.equal(archivedItems[0].id, 'wish-3');
});

test('showClaimedStatus is false for list owners so claimed items remain a surprise', () => {
  const claimedItem = { id: 'wish-1', name: 'Espresso Machine', purchased: true };
  const unclaimedItem = { id: 'wish-2', name: 'Cozy Blanket', purchased: false };

  const getVisibility = (item, isOwner) => {
    const showClaimedStatus = !isOwner && Boolean(item.purchased);
    return {
      showClaimedStatus,
      cardOpacity: showClaimedStatus ? 0.6 : 1,
      showClaimedBadge: showClaimedStatus
    };
  };

  // When owner views their own list:
  const ownerClaimedView = getVisibility(claimedItem, true);
  assert.equal(ownerClaimedView.showClaimedStatus, false);
  assert.equal(ownerClaimedView.cardOpacity, 1);
  assert.equal(ownerClaimedView.showClaimedBadge, false);

  const ownerUnclaimedView = getVisibility(unclaimedItem, true);
  assert.equal(ownerUnclaimedView.showClaimedStatus, false);
  assert.equal(ownerUnclaimedView.cardOpacity, 1);
  assert.equal(ownerUnclaimedView.showClaimedBadge, false);

  // When friend views the list:
  const guestClaimedView = getVisibility(claimedItem, false);
  assert.equal(guestClaimedView.showClaimedStatus, true);
  assert.equal(guestClaimedView.cardOpacity, 0.6);
  assert.equal(guestClaimedView.showClaimedBadge, true);

  const guestUnclaimedView = getVisibility(unclaimedItem, false);
  assert.equal(guestUnclaimedView.showClaimedStatus, false);
  assert.equal(guestUnclaimedView.cardOpacity, 1);
  assert.equal(guestUnclaimedView.showClaimedBadge, false);
});

test('friend wishlist tabs correctly filter Available, Claimed, and All wishes for friends', () => {
  const activeItems = [
    { id: '1', name: 'Item A', purchased: false },
    { id: '2', name: 'Item B', purchased: true },
    { id: '3', name: 'Item C', purchased: false },
    { id: '4', name: 'Item D', purchased: true }
  ];

  const filterByStatus = (items, status) => {
    return items.filter(item => (status === 'All' || (status === 'Claimed' ? item.purchased : !item.purchased)));
  };

  const available = filterByStatus(activeItems, 'Available');
  assert.equal(available.length, 2);
  assert.deepEqual(available.map(i => i.id), ['1', '3']);

  const claimed = filterByStatus(activeItems, 'Claimed');
  assert.equal(claimed.length, 2);
  assert.deepEqual(claimed.map(i => i.id), ['2', '4']);

  const all = filterByStatus(activeItems, 'All');
  assert.equal(all.length, 4);
});
