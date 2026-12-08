'use strict';

// Deliberately fake, in-memory sample records. No external services or credentials.
const inventory = [
  { id: 'SKU-1001', name: 'A4 Copy Paper', category: 'Office', quantity: 42, reorderLevel: 15, location: 'Shelf A1' },
  { id: 'SKU-1002', name: 'Blue Ballpoint Pens', category: 'Office', quantity: 8, reorderLevel: 20, location: 'Shelf A2' },
  { id: 'SKU-1003', name: 'Desk Organizer', category: 'Office', quantity: 13, reorderLevel: 10, location: 'Shelf A3' },
  { id: 'SKU-2001', name: 'USB-C Cable', category: 'Electronics', quantity: 4, reorderLevel: 12, location: 'Shelf B1' },
  { id: 'SKU-2002', name: 'Wireless Mouse', category: 'Electronics', quantity: 21, reorderLevel: 8, location: 'Shelf B2' },
  { id: 'SKU-3001', name: 'Packing Tape', category: 'Shipping', quantity: 6, reorderLevel: 10, location: 'Shelf C1' },
  { id: 'SKU-3002', name: 'Cardboard Box (Small)', category: 'Shipping', quantity: 35, reorderLevel: 10, location: 'Shelf C2' },
  { id: 'SKU-4001', name: 'Hand Sanitizer', category: 'Supplies', quantity: 0, reorderLevel: 6, location: 'Shelf D1' }
];

function getInventory({ lowStockOnly = false } = {}) {
  return lowStockOnly
    ? inventory.filter((item) => item.quantity <= item.reorderLevel)
    : [...inventory];
}

module.exports = { getInventory };
