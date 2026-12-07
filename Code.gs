const SHEET_PRODUCTS = 'Produk';
const SHEET_SETTINGS = 'Pengaturan';
const SHEET_ADMIN = 'Admin';
const DRIVE_FOLDER_NAME = 'Foto_Katalog_Mebel';
const DEFAULT_ADMIN_PIN = '1234';

function getSpreadsheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  let prodSheet = ss.getSheetByName(SHEET_PRODUCTS);
  if (!prodSheet) {
    prodSheet = ss.insertSheet(SHEET_PRODUCTS);
    prodSheet.appendRow([
      'id', 'nama', 'kategori', 'jenis_kayu', 'ukuran',
      'harga', 'satuan', 'status_stok', 'deskripsi', 'foto_url', 'updated_at'
    ]);
  }

  let setSheet = ss.getSheetByName(SHEET_SETTINGS);
  if (!setSheet) {
    setSheet = ss.insertSheet(SHEET_SETTINGS);
    setSheet.appendRow(['key', 'value']);
    setSheet.appendRow(['nama_toko', 'Mebel Cak Mansur']);
    setSheet.appendRow(['wa_admin', '6285258087242']);
    setSheet.appendRow(['alamat_toko', 'Lek Kolek, Desa Bandang, Kec. Kokop, Kab. Bangkalan']);
    setSheet.appendRow(['maps_url', 'https://maps.google.com']);
  }

  let adminSheet = ss.getSheetByName(SHEET_ADMIN);
  if (!adminSheet) {
    adminSheet = ss.insertSheet(SHEET_ADMIN);
    adminSheet.appendRow(['key', 'value']);
    adminSheet.appendRow(['admin_pin', DEFAULT_ADMIN_PIN]);
    adminSheet.getRange(2, 2).setNumberFormat('@');
  }

  return { ss, prodSheet, setSheet, adminSheet };
}

function getAdminPin(adminSheet) {
  const rows = adminSheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === 'admin_pin') {
      const val = String(rows[i][1] || '').trim();
      return val || DEFAULT_ADMIN_PIN;
    }
  }
  return DEFAULT_ADMIN_PIN;
}

function setAdminPin(adminSheet, newPin) {
  const rows = adminSheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === 'admin_pin') {
      const cell = adminSheet.getRange(i + 1, 2);
      cell.setNumberFormat('@');
      cell.setValue(String(newPin));
      return;
    }
  }
  adminSheet.appendRow(['admin_pin', String(newPin)]);
  adminSheet.getRange(adminSheet.getLastRow(), 2).setNumberFormat('@');
}

function getOrCreateFolder() {
  const folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

function uploadBase64Image(base64Data, fileName) {
  if (!base64Data || !base64Data.includes(',')) return '';
  const parts = base64Data.split(',');
  const mimeMatch = parts[0].match(/data:(.*?);base64/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const bytes = Utilities.base64Decode(parts[1]);
  const blob = Utilities.newBlob(bytes, mimeType, fileName || ('produk_' + Date.now() + '.jpg'));

  const folder = getOrCreateFolder();
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1600';
}

function parseFotoUrls(rawVal) {
  return String(rawVal || '')
    .split('||')
    .map(u => u.trim())
    .filter(Boolean);
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const { prodSheet, setSheet } = getSpreadsheet();
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'getData';

    if (action === 'getData') {
      const prodRows = prodSheet.getDataRange().getValues();
      const products = [];
      for (let i = 1; i < prodRows.length; i++) {
        const r = prodRows[i];
        if (!r[0]) continue;
        const urls = parseFotoUrls(r[9]);
        products.push({
          id: String(r[0]),
          nama: String(r[1] || ''),
          kategori: String(r[2] || ''),
          jenis_kayu: String(r[3] || ''),
          ukuran: String(r[4] || ''),
          harga: (r[5] === '' || r[5] === null || r[5] === undefined || Number(r[5]) <= 0) ? '' : Number(r[5]),
          satuan: String(r[6] || '').trim(),
          status_stok: String(r[7] || 'Ready Stock'),
          deskripsi: String(r[8] || ''),
          foto_url: urls[0] || '',
          foto_urls: urls,
          updated_at: String(r[10] || '')
        });
      }

      const setRows = setSheet.getDataRange().getValues();
      const settings = {};
      for (let i = 1; i < setRows.length; i++) {
        if (setRows[i][0]) {
          settings[String(setRows[i][0])] = String(setRows[i][1] || '');
        }
      }

      return jsonResponse({ ok: true, products: products.reverse(), settings });
    }

    return jsonResponse({ ok: false, error: 'Action tidak dikenali' });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const action = payload.action;
    const pin = String(payload.pin || '').trim();

    const { prodSheet, setSheet, adminSheet } = getSpreadsheet();
    const savedPin = getAdminPin(adminSheet);

    if (pin !== savedPin && action !== 'ping') {
      return jsonResponse({ ok: false, error: 'Password admin salah' });
    }

    if (action === 'verifyPin') {
      return jsonResponse({ ok: true });
    }

    if (action === 'changePin') {
      const newPin = String(payload.new_pin || '').trim();
      if (newPin.length < 4) {
        return jsonResponse({ ok: false, error: 'Password baru minimal 4 karakter' });
      }
      setAdminPin(adminSheet, newPin);
      return jsonResponse({ ok: true });
    }

    if (action === 'saveProduct') {
      const p = payload.product || {};
      const existingUrls = Array.isArray(p.foto_urls) ? p.foto_urls.filter(Boolean) : [];
      const newBase64List = Array.isArray(p.fotos_base64) ? p.fotos_base64.filter(Boolean) : [];

      const uploadedUrls = [];
      const cleanPrefix = (p.nama || 'kayu').replace(/[^a-zA-Z0-9_-]/g, '_');
      for (let i = 0; i < newBase64List.length; i++) {
        if (existingUrls.length + uploadedUrls.length >= 5) break;
        const url = uploadBase64Image(newBase64List[i], `${cleanPrefix}_${Date.now()}_${i + 1}.jpg`);
        if (url) uploadedUrls.push(url);
      }

      const finalUrls = [...existingUrls, ...uploadedUrls].slice(0, 5);
      const joinedFotoUrls = finalUrls.join('||');
      const hargaVal = (p.harga === '' || p.harga === null || p.harga === undefined || Number(p.harga) <= 0) ? '' : Number(p.harga);
      const satuanVal = String(p.satuan || '').trim();

      const nowStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm');
      const rows = prodSheet.getDataRange().getValues();
      let foundRowIndex = -1;

      if (p.id) {
        for (let i = 1; i < rows.length; i++) {
          if (String(rows[i][0]) === String(p.id)) {
            foundRowIndex = i + 1;
            break;
          }
        }
      }

      const newId = p.id || ('KYN-' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyMMddHHmmss'));

      if (foundRowIndex > 0) {
        prodSheet.getRange(foundRowIndex, 1, 1, 11).setValues([[
          newId,
          p.nama || '',
          p.kategori || '',
          p.jenis_kayu || '',
          p.ukuran || '',
          hargaVal,
          satuanVal,
          p.status_stok || 'Ready Stock',
          p.deskripsi || '',
          joinedFotoUrls,
          nowStr
        ]]);
      } else {
        prodSheet.appendRow([
          newId,
          p.nama || '',
          p.kategori || '',
          p.jenis_kayu || '',
          p.ukuran || '',
          hargaVal,
          satuanVal,
          p.status_stok || 'Ready Stock',
          p.deskripsi || '',
          joinedFotoUrls,
          nowStr
        ]);
      }

      return jsonResponse({ ok: true, id: newId, foto_urls: finalUrls });
    }

    if (action === 'deleteProduct') {
      const id = String(payload.id || '');
      const rows = prodSheet.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) === id) {
          prodSheet.deleteRow(i + 1);
          return jsonResponse({ ok: true });
        }
      }
      return jsonResponse({ ok: false, error: 'Produk tidak ditemukan' });
    }

    if (action === 'saveSettings') {
      const s = payload.settings || {};
      const entries = Object.entries(s);
      setSheet.clear();
      setSheet.appendRow(['key', 'value']);
      entries.forEach(([k, v]) => {
        setSheet.appendRow([String(k), String(v || '')]);
      });
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: false, error: 'Aksi tidak valid' });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message });
  }
}