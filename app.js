const GAS_WEB_APP_URL = 'https://script.google.com/macros/s/AKfycbyls4wzuh5vPAsnhxP1pRUqkeeQLrqjIB1no40coPZF3DFujpzC9wI9z0q355AmjEfibA/exec';

let allProducts = [];
let storeSettings = {
  nama_toko: 'Mebel Cak Mansur',
  wa_admin: '6285258087242',
  alamat_toko: 'Lek Kolek, Desa Bandang Laok, Kec. Kokop, Kab. Bangkalan',
  maps_url: ''
};
let activeCategory = 'ALL';
let activeWood = 'ALL';
let searchQuery = '';
let selectedProduct = null;
let modalPhotos = [];
let currentPhotoIndex = 0;
let touchStartX = 0;
let deferredPrompt = null;

function formatRupiah(num) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(Number(num || 0));
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildProductShareUrl(productId) {
  const url = new URL(window.location.href);
  url.searchParams.set('produk', productId);
  return url.toString();
}

function getCleanCatalogUrl() {
  const url = new URL(window.location.href);
  url.searchParams.delete('produk');
  return url.toString();
}

function buildWhatsAppUrl(product, note) {
  const cleanPhone = String(storeSettings.wa_admin || '6285258087242').replace(/\D/g, '');
  const shareUrl = buildProductShareUrl(product.id);
  const hasPrice = product.harga !== '' && Number(product.harga) > 0;
  const satuanText = String(product.satuan || '').trim();
  const priceText = hasPrice
    ? `${formatRupiah(product.harga)}${satuanText ? ` / ${satuanText}` : ''}`
    : '';

  const lines = [
    `Halo Admin *${storeSettings.nama_toko || 'Mebel Cak Mansur'}*, saya ingin memesan produk berikut:`,
    ``,
    `• *Produk:* ${product.nama}`,
    `• *Kategori:* ${product.kategori}`,
    `• *Jenis Kayu:* ${product.jenis_kayu}`,
    `• *Ukuran:* ${product.ukuran || '-'}`,
    priceText ? `• *Harga:* ${priceText}` : null,
    `• *Status:* ${product.status_stok}`,
    note ? `• *Catatan/Jumlah:* ${note}` : null,
    `• *Link Produk:* ${shareUrl}`,
    ``,
    `Mohon info ketersediaan dan ongkirnya. Terima kasih.`
  ].filter(Boolean);

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

function applyStoreSettings() {
  if (storeSettings.nama_toko) {
    document.getElementById('pageTitle').textContent = `${storeSettings.nama_toko} - Katalog Kayu`;
    document.getElementById('storeName').textContent = storeSettings.nama_toko;
    document.getElementById('footerStore').textContent = storeSettings.nama_toko;
  }
  if (storeSettings.alamat_toko) {
    document.getElementById('storeAddress').textContent = storeSettings.alamat_toko;
  }
  const cleanPhone = String(storeSettings.wa_admin || '6285258087242').replace(/\D/g, '');
  const generalWa = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(`Halo Admin ${storeSettings.nama_toko || 'Mebel Cak Mansur'}, saya ingin bertanya mengenai produk kusen / rangka kayu.`)}`;
  document.getElementById('headerWaLink').href = generalWa;
  document.getElementById('floatingWaBtn').href = generalWa;

  if (storeSettings.maps_url) {
    document.getElementById('mapsLink').href = storeSettings.maps_url;
    document.getElementById('mapsLinkTop').href = storeSettings.maps_url;
  }
}

function populateWoodFilter() {
  const selects = [document.getElementById('woodFilter'), document.getElementById('woodFilterMobile')];
  const woods = [...new Set(allProducts.map(p => (p.jenis_kayu || '').trim()).filter(Boolean))];
  selects.forEach(select => {
    if (!select) return;
    select.innerHTML = '<option value="ALL">Semua Jenis Kayu</option>';
    woods.forEach(w => {
      const opt = document.createElement('option');
      opt.value = w;
      opt.textContent = w;
      select.appendChild(opt);
    });
  });
}

function renderProducts() {
  const grid = document.getElementById('productGrid');
  const statusEl = document.getElementById('statusMessage');
  const counterEl = document.getElementById('resultCounter');

  const filtered = allProducts.filter(p => {
    const matchCat = activeCategory === 'ALL' || p.kategori === activeCategory;
    const matchWood = activeWood === 'ALL' || p.jenis_kayu === activeWood;
    const q = searchQuery.toLowerCase().trim();
    const matchSearch = !q ||
      (p.nama || '').toLowerCase().includes(q) ||
      (p.jenis_kayu || '').toLowerCase().includes(q) ||
      (p.ukuran || '').toLowerCase().includes(q) ||
      (p.deskripsi || '').toLowerCase().includes(q);
    return matchCat && matchWood && matchSearch;
  });

  counterEl.textContent = `Menampilkan ${filtered.length} dari ${allProducts.length} produk`;

  if (filtered.length === 0) {
    grid.innerHTML = '';
    statusEl.textContent = 'Tidak ada produk yang cocok dengan filter atau pencarian saat ini.';
    statusEl.classList.remove('hidden');
    return;
  }

  statusEl.classList.add('hidden');
  grid.innerHTML = filtered.map(p => {
    const photos = Array.isArray(p.foto_urls) && p.foto_urls.length
      ? p.foto_urls
      : (p.foto_url ? [p.foto_url] : []);
    const imgSrc = photos[0] || 'https://placehold.co/600x450/f5f5f4/78716c?text=Foto+Produk+Kayu';
    const isOut = (p.status_stok || '').toLowerCase().includes('habis');
    const stockBadgeClass = isOut
      ? 'bg-red-50 text-red-700 border-red-200'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';
    const woodText = (p.jenis_kayu || '-').trim();
    const woodLabel = woodText.toLowerCase().startsWith('kayu') ? woodText : `Kayu ${woodText}`;
    const hasPrice = p.harga !== '' && Number(p.harga) > 0;
    const satuanText = String(p.satuan || '').trim();

    return `
      <article
        onclick="openProductModal('${escapeHtml(p.id)}')"
        class="group bg-white rounded-xl border border-stone-200 overflow-hidden hover:shadow-lg hover:border-red-800/40 transition-all duration-200 cursor-pointer flex flex-col"
      >
        <div class="aspect-[4/3] bg-stone-100 overflow-hidden relative">
          <img
            src="${escapeHtml(imgSrc)}"
            alt="${escapeHtml(p.nama)}"
            loading="lazy"
            class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
          <span class="absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-400 text-stone-950 shadow-xs">
            ${escapeHtml(p.kategori)}
          </span>
          ${photos.length > 1 ? `<span class="absolute bottom-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-900/75 text-white">${photos.length} Foto</span>` : ''}
        </div>

        <div class="p-3 sm:p-4 flex-1 flex flex-col justify-between space-y-3">
          <div class="space-y-1">
            <div class="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-stone-500">
              ${escapeHtml(woodLabel)}
            </div>
            <h3 class="font-bold text-stone-900 text-xs sm:text-sm leading-snug line-clamp-2 group-hover:text-red-800 transition">
              ${escapeHtml(p.nama)}
            </h3>
            <p class="text-[11px] text-stone-500 line-clamp-1">
              ${escapeHtml(p.ukuran || 'Ukuran standar / kustom')}
            </p>
          </div>

          <div class="pt-2.5 border-t border-stone-100 flex items-end justify-between gap-1.5">
            <div>
              ${hasPrice ? `
                <div class="font-extrabold text-red-800 text-sm sm:text-base leading-none">
                  ${formatRupiah(p.harga)}
                </div>
                ${satuanText ? `
                  <div class="text-[10px] text-stone-400 mt-0.5">
                    / ${escapeHtml(satuanText)}
                  </div>
                ` : ''}
              ` : ''}
            </div>
            <span class="px-2 py-0.5 rounded text-[10px] font-semibold border ${stockBadgeClass} shrink-0">
              ${escapeHtml(p.status_stok || 'Tersedia')}
            </span>
          </div>
        </div>
      </article>
    `;
  }).join('');
}

function updateModalWALink() {
  if (!selectedProduct) return;
  const note = document.getElementById('buyerNote').value.trim();
  document.getElementById('btnCheckoutWA').href = buildWhatsAppUrl(selectedProduct, note);
}

function renderModalGallery() {
  const imgEl = document.getElementById('modalImg');
  const prevBtn = document.getElementById('btnPrevPhoto');
  const nextBtn = document.getElementById('btnNextPhoto');
  const counterEl = document.getElementById('modalPhotoCounter');
  const thumbStrip = document.getElementById('modalThumbStrip');

  const activeSrc = modalPhotos[currentPhotoIndex] || 'https://placehold.co/800x600/f5f5f4/78716c?text=Foto+Produk+Kayu';
  imgEl.src = activeSrc;
  document.getElementById('modalZoomBox').classList.remove('is-zoomed');

  const hasMultiple = modalPhotos.length > 1;
  prevBtn.classList.toggle('hidden', !hasMultiple);
  nextBtn.classList.toggle('hidden', !hasMultiple);
  counterEl.classList.toggle('hidden', !hasMultiple);
  thumbStrip.classList.toggle('hidden', !hasMultiple);

  if (hasMultiple) {
    counterEl.textContent = `${currentPhotoIndex + 1} / ${modalPhotos.length}`;
    thumbStrip.innerHTML = modalPhotos.map((src, idx) => `
      <button
        type="button"
        onclick="goToModalPhoto(${idx})"
        class="shrink-0 w-16 h-12 rounded-lg overflow-hidden border-2 transition cursor-pointer ${idx === currentPhotoIndex ? 'border-red-700 ring-1 ring-red-700' : 'border-stone-200 opacity-70 hover:opacity-100'}"
      >
        <img src="${escapeHtml(src)}" alt="Foto ${idx + 1}" class="w-full h-full object-cover" />
      </button>
    `).join('');
  }
}

window.goToModalPhoto = function(idx) {
  if (modalPhotos.length === 0) return;
  currentPhotoIndex = (idx + modalPhotos.length) % modalPhotos.length;
  renderModalGallery();
};

// --- Manajemen Modal & History API (Tombol Back HP) ---
function hideProductModalUI() {
  document.getElementById('detailModal').classList.add('hidden');
  document.body.classList.remove('overflow-hidden');
  selectedProduct = null;
}

function openProductModal(productId, pushHistory = true) {
  const prod = allProducts.find(p => String(p.id) === String(productId));
  if (!prod) return;
  selectedProduct = prod;

  modalPhotos = Array.isArray(prod.foto_urls) && prod.foto_urls.length
    ? prod.foto_urls
    : (prod.foto_url ? [prod.foto_url] : []);
  currentPhotoIndex = 0;

  document.getElementById('modalCode').textContent = `KODE: ${prod.id}`;
  document.getElementById('modalImg').alt = prod.nama;
  renderModalGallery();

  document.getElementById('modalCategory').textContent = prod.kategori || 'Produk Kayu';
  document.getElementById('modalWood').textContent = prod.jenis_kayu || '-';
  document.getElementById('modalStock').textContent = prod.status_stok || 'Tersedia';
  document.getElementById('modalTitle').textContent = prod.nama;

  const modalPriceEl = document.getElementById('modalPrice');
  const hasPrice = prod.harga !== '' && Number(prod.harga) > 0;
  const satuanText = String(prod.satuan || '').trim();
  if (hasPrice) {
    modalPriceEl.textContent = `${formatRupiah(prod.harga)}${satuanText ? ` / ${satuanText}` : ''}`;
    modalPriceEl.classList.remove('hidden');
  } else {
    modalPriceEl.textContent = '';
    modalPriceEl.classList.add('hidden');
  }

  document.getElementById('modalSize').textContent = prod.ukuran || 'Hubungi admin untuk detail ukuran';
  document.getElementById('modalDesc').textContent = prod.deskripsi || 'Tidak ada keterangan tambahan.';
  document.getElementById('buyerNote').value = '';

  updateModalWALink();
  document.getElementById('detailModal').classList.remove('hidden');
  document.body.classList.add('overflow-hidden');

  if (pushHistory) {
    history.pushState({ modal: 'product', id: prod.id }, '', buildProductShareUrl(prod.id));
  }
}

function closeProductModal() {
  if (history.state && history.state.modal === 'product') {
    history.back();
  } else {
    hideProductModalUI();
    history.replaceState({}, '', getCleanCatalogUrl());
  }
}

function hideHowToModalUI() {
  document.getElementById('howToModal').classList.add('hidden');
  document.body.classList.remove('overflow-hidden');
}

function openHowToModal() {
  document.getElementById('howToModal').classList.remove('hidden');
  document.body.classList.add('overflow-hidden');
  history.pushState({ modal: 'howto' }, '');
}

function closeHowToModal() {
  if (history.state && history.state.modal === 'howto') {
    history.back();
  } else {
    hideHowToModalUI();
  }
}

// Tangkap tombol Back / Forward HP & browser
window.addEventListener('popstate', (e) => {
  const detailOpen = !document.getElementById('detailModal').classList.contains('hidden');
  const howToOpen = !document.getElementById('howToModal').classList.contains('hidden');

  if (detailOpen && (!e.state || e.state.modal !== 'product')) {
    hideProductModalUI();
  }
  if (howToOpen && (!e.state || e.state.modal !== 'howto')) {
    hideHowToModalUI();
  }
  if (e.state && e.state.modal === 'product' && e.state.id && !detailOpen) {
    openProductModal(e.state.id, false);
  }
});

// Tutup modal dengan tombol Esc di desktop
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!document.getElementById('detailModal').classList.contains('hidden')) {
    closeProductModal();
  } else if (!document.getElementById('howToModal').classList.contains('hidden')) {
    closeHowToModal();
  }
});

async function loadCatalogData() {
  const skeletonEl = document.getElementById('skeletonGrid');
  const statusEl = document.getElementById('statusMessage');
  const counterEl = document.getElementById('resultCounter');

  applyStoreSettings();

  try {
    const res = await fetch(`${GAS_WEB_APP_URL}?action=getData`);
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Gagal memuat data');

    allProducts = data.products || [];
    if (data.settings) {
      storeSettings = { ...storeSettings, ...data.settings };
      applyStoreSettings();
    }

    populateWoodFilter();
    skeletonEl.classList.add('hidden');
    renderProducts();

    const params = new URLSearchParams(window.location.search);
    const targetId = params.get('produk');
    if (targetId) {
      // Simpan base state katalog dulu agar tombol Back HP menutup modal, bukan keluar aplikasi
      history.replaceState({ modal: null }, '', getCleanCatalogUrl());
      openProductModal(targetId, true);
    }
  } catch (err) {
    skeletonEl.classList.add('hidden');
    counterEl.textContent = 'Menampilkan 0 dari 0 produk';
    statusEl.textContent = 'Gagal memuat katalog. Periksa koneksi internet atau konfigurasi URL Google Apps Script.';
    statusEl.classList.remove('hidden');
  }
}

// Event Listeners Pencarian & Filter
document.getElementById('searchInput').addEventListener('input', (e) => {
  searchQuery = e.target.value;
  renderProducts();
});

function handleWoodChange(val) {
  activeWood = val;
  document.getElementById('woodFilter').value = val;
  document.getElementById('woodFilterMobile').value = val;
  renderProducts();
}

document.getElementById('woodFilter').addEventListener('change', (e) => handleWoodChange(e.target.value));
document.getElementById('woodFilterMobile').addEventListener('change', (e) => handleWoodChange(e.target.value));

document.querySelectorAll('.cat-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.cat-btn').forEach(b => {
      const isAll = b.getAttribute('data-cat') === 'ALL';
      b.classList.remove('active', 'text-red-800', 'font-bold', 'bg-red-50');
      if (!isAll) b.classList.add('text-stone-700', 'font-medium');
    });

    const isTargetAll = btn.getAttribute('data-cat') === 'ALL';
    btn.classList.add('active');
    if (!isTargetAll) {
      btn.classList.remove('text-stone-700', 'font-medium');
      btn.classList.add('text-red-800', 'font-bold', 'bg-red-50');
    }

    activeCategory = btn.getAttribute('data-cat');
    renderProducts();
  });
});

// Modal Detail & Galeri Swipe/Zoom
document.getElementById('closeModalBtn').addEventListener('click', closeProductModal);
document.getElementById('detailModal').addEventListener('click', (e) => {
  if (e.target.id === 'detailModal') closeProductModal();
});
document.getElementById('modalZoomBox').addEventListener('click', function () {
  this.classList.toggle('is-zoomed');
});
document.getElementById('btnPrevPhoto').addEventListener('click', (e) => {
  e.stopPropagation();
  window.goToModalPhoto(currentPhotoIndex - 1);
});
document.getElementById('btnNextPhoto').addEventListener('click', (e) => {
  e.stopPropagation();
  window.goToModalPhoto(currentPhotoIndex + 1);
});

const zoomBoxEl = document.getElementById('modalZoomBox');
zoomBoxEl.addEventListener('touchstart', (e) => {
  touchStartX = e.changedTouches[0].screenX;
}, { passive: true });
zoomBoxEl.addEventListener('touchend', (e) => {
  if (modalPhotos.length <= 1) return;
  const diffX = e.changedTouches[0].screenX - touchStartX;
  if (Math.abs(diffX) > 45) {
    if (diffX < 0) window.goToModalPhoto(currentPhotoIndex + 1);
    else window.goToModalPhoto(currentPhotoIndex - 1);
  }
}, { passive: true });

document.getElementById('buyerNote').addEventListener('input', updateModalWALink);

document.getElementById('btnCopyLink').addEventListener('click', () => {
  if (!selectedProduct) return;
  const link = buildProductShareUrl(selectedProduct.id);
  navigator.clipboard?.writeText(link);
  const btn = document.getElementById('btnCopyLink');
  const orig = btn.textContent;
  btn.textContent = 'Link Tersalin!';
  setTimeout(() => { btn.textContent = orig; }, 1800);
});

// Modal Cara Pesan
document.getElementById('btnOpenHowTo').addEventListener('click', openHowToModal);
document.getElementById('closeHowToBtn').addEventListener('click', closeHowToModal);
document.getElementById('howToModal').addEventListener('click', (e) => {
  if (e.target.id === 'howToModal') closeHowToModal();
});

// PWA Service Worker & Install Banner
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  document.getElementById('installBanner').classList.remove('hidden');
});

document.getElementById('btnInstallApp').addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  document.getElementById('installBanner').classList.add('hidden');
});

document.getElementById('btnDismissInstall').addEventListener('click', () => {
  document.getElementById('installBanner').classList.add('hidden');
});

loadCatalogData();