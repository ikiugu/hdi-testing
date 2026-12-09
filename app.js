const filter = document.querySelector('#low-stock-filter');
const tbody = document.querySelector('#inventory-body');
const fmt = new Intl.NumberFormat('en-US');

function statusFor(item) {
  if (item.quantity === 0) return { label: 'Out of stock', className: 'out' };
  if (item.quantity <= item.reorderLevel) return { label: 'Low stock', className: 'low' };
  return { label: 'In stock', className: 'in' };
}

function render(items, allItems) {
  const lowStock = allItems.filter((item) => item.quantity <= item.reorderLevel).length;
  const outOfStock = allItems.filter((item) => item.quantity === 0).length;
  document.querySelector('#total-items').textContent = fmt.format(allItems.length);
  document.querySelector('#total-units').textContent = fmt.format(allItems.reduce((sum, item) => sum + item.quantity, 0));
  document.querySelector('#low-stock-count').textContent = fmt.format(lowStock);
  document.querySelector('#out-of-stock-count').textContent = fmt.format(outOfStock);
  document.querySelector('#item-count').textContent = `${fmt.format(items.length)} ${items.length === 1 ? 'item' : 'items'}`;
  document.querySelector('#showing-count').textContent = fmt.format(items.length);
  document.querySelector('#footer-count').textContent = fmt.format(items.length);
  document.querySelector('#footer-total').textContent = fmt.format(allItems.length);
  if (!items.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-state">No items match this filter.</td></tr>';
    return;
  }
  if (!items.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-state">No items match this filter.</td></tr>';
    return;
  }
  tbody.replaceChildren(...items.map((item) => {
    const status = statusFor(item);
    const row = document.createElement('tr');
    const cells = [
      ['item-name', item.name], ['sku', item.id], ['category', item.category],
      ['quantity', fmt.format(item.quantity)], ['reorder', fmt.format(item.reorderLevel)], ['location', item.location]
    ];
    for (const [className, value] of cells) {
      const cell = document.createElement('td');
      cell.className = className;
      cell.textContent = value;
      row.append(cell);
    }
    const badgeCell = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = `badge ${status.className}`;
    badge.textContent = status.label;
    badgeCell.append(badge);
    row.append(badgeCell);
    const receiveCell = document.createElement('td');
    const receiveButton = document.createElement('button');
    receiveButton.type = 'button';
    receiveButton.className = 'receive-unit';
    receiveButton.textContent = 'Receive 1 unit';
    receiveButton.setAttribute('aria-label', `Receive 1 unit of ${item.name}`);
    receiveButton.addEventListener('click', async () => {
      receiveButton.disabled = true;
      try {
        const response = await fetch(`/api/inventory/${encodeURIComponent(item.id)}/receipts`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ quantity: 1 })
        });
        if (!response.ok) throw new Error('Receipt request failed');
        document.querySelector('#announce').textContent = `Received 1 unit of ${item.name}.`;
        await loadInventory();
      } catch {
        document.querySelector('#announce').textContent = `Could not receive 1 unit of ${item.name}.`;
        receiveButton.disabled = false;
      }
    });
    receiveCell.append(receiveButton);
    row.append(receiveCell);
    return row;
  }));
}

async function loadInventory() {
  tbody.innerHTML = '<tr><td colspan="8" class="empty-state">Loading inventory…</td></tr>';
  try {
    const [visibleResponse, allResponse] = await Promise.all([
      fetch(`/api/inventory?lowStockOnly=${filter.checked}`),
      fetch('/api/inventory')
    ]);
    if (!visibleResponse.ok || !allResponse.ok) throw new Error('Inventory API request failed');
    const [visible, all] = await Promise.all([visibleResponse.json(), allResponse.json()]);
    render(visible.items, all.items);
    document.querySelector('#announce').textContent = `${visible.count} inventory items shown.`;
  } catch {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-state error-state">Could not load inventory. Please refresh to try again.</td></tr>';
    document.querySelector('#announce').textContent = 'Could not load inventory.';
  }
}

filter.addEventListener('change', loadInventory);
loadInventory();
