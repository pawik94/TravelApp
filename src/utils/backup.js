import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';
import { getDB } from '../database/db';

const BACKUP_VERSION = 1;

// ─── Helper: share file ───────────────────────────────────────────────────────
const shareFile = async (filePath, mimeType, title) => {
  try {
    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      Alert.alert('Błąd', 'Udostępnianie plików niedostępne na tym urządzeniu.');
      return;
    }
    await Sharing.shareAsync(filePath, { mimeType, dialogTitle: title });
  } catch (e) {
    Alert.alert('Błąd eksportu', e.message || 'Nie udało się udostępnić pliku.');
  }
};

// ─── EKSPORT JEDNEJ PODRÓŻY — JSON ───────────────────────────────────────────
export const exportTripJSON = async (tripId, tripName) => {
  try {
    const db = await getDB();
    const trip       = await db.getFirstAsync('SELECT * FROM trips WHERE id=?', [tripId]);
    const travelers  = await db.getAllAsync('SELECT * FROM travelers WHERE trip_id=?', [tripId]);
    const pairs      = await db.getAllAsync('SELECT * FROM pairs WHERE trip_id=?', [tripId]);
    const categories = await db.getAllAsync('SELECT * FROM categories WHERE trip_id=?', [tripId]);
    const expenses   = await db.getAllAsync('SELECT * FROM expenses WHERE trip_id=?', [tripId]);
    const payments   = await db.getAllAsync('SELECT * FROM payments WHERE trip_id=?', [tripId]);
    for (const exp of expenses) {
      exp.shares = await db.getAllAsync(
        'SELECT traveler_id, custom_amount FROM expense_shares WHERE expense_id=?', [exp.id]
      );
    }
    const backup = { version: BACKUP_VERSION, exported_at: new Date().toISOString(), trip, travelers, pairs, categories, expenses, payments };
    const json     = JSON.stringify(backup, null, 2);
    const safeName = tripName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = 'backup_' + safeName + '_' + Date.now() + '.json';
    const filePath = FileSystem.cacheDirectory + fileName;
    await FileSystem.writeAsStringAsync(filePath, json, { encoding: FileSystem.EncodingType.UTF8 });
    await shareFile(filePath, 'application/json', 'Eksport: ' + tripName);
  } catch (e) {
    Alert.alert('Błąd', 'Nie udało się wyeksportować podróży.\n' + (e.message||''));
  }
};

// ─── EKSPORT JEDNEJ PODRÓŻY — CSV ────────────────────────────────────────────
export const exportTripCSVFile = async (tripId, tripName, csvContent) => {
  try {
    const safeName = tripName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = 'wydatki_' + safeName + '_' + Date.now() + '.csv';
    const filePath = FileSystem.cacheDirectory + fileName;
    await FileSystem.writeAsStringAsync(filePath, csvContent, { encoding: FileSystem.EncodingType.UTF8 });
    await shareFile(filePath, 'text/csv', 'Eksport CSV: ' + tripName);
  } catch (e) {
    Alert.alert('Błąd', 'Nie udało się wyeksportować CSV.\n' + (e.message||''));
  }
};

// ─── EKSPORT WSZYSTKICH PODRÓŻY — JSON ───────────────────────────────────────
export const exportAllTripsJSON = async () => {
  try {
    const db = await getDB();
    const allTrips = await db.getAllAsync('SELECT * FROM trips ORDER BY created_at DESC');

    if (allTrips.length === 0) {
      Alert.alert('Brak danych', 'Nie masz jeszcze żadnych podróży do zapisania.');
      return;
    }

    const backups = [];
    for (const trip of allTrips) {
      const travelers  = await db.getAllAsync('SELECT * FROM travelers WHERE trip_id=?', [trip.id]);
      const pairs      = await db.getAllAsync('SELECT * FROM pairs WHERE trip_id=?', [trip.id]);
      const categories = await db.getAllAsync('SELECT * FROM categories WHERE trip_id=?', [trip.id]);
      const expenses   = await db.getAllAsync('SELECT * FROM expenses WHERE trip_id=?', [trip.id]);
      const payments   = await db.getAllAsync('SELECT * FROM payments WHERE trip_id=?', [trip.id]);
      for (const exp of expenses) {
        exp.shares = await db.getAllAsync(
          'SELECT traveler_id, custom_amount FROM expense_shares WHERE expense_id=?', [exp.id]
        );
      }
      backups.push({ version: 1, exported_at: new Date().toISOString(), trip, travelers, pairs, categories, expenses, payments });
    }

    const payload  = { version: 1, exported_at: new Date().toISOString(), trips: backups };
    const json     = JSON.stringify(payload, null, 2);
    const fileName = 'TravelExpenses_backup_' + Date.now() + '.json';
    const filePath = FileSystem.cacheDirectory + fileName;
    await FileSystem.writeAsStringAsync(filePath, json, { encoding: FileSystem.EncodingType.UTF8 });
    await shareFile(filePath, 'application/json', 'Kopia zapasowa Travel Expenses');
  } catch (e) {
    Alert.alert('Błąd eksportu', 'Nie udało się wyeksportować danych.\n' + (e.message||''));
  }
};

// ─── IMPORT ──────────────────────────────────────────────────────────────────
export const importTripJSON = async () => {
  let result;
  try {
    result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  } catch (e) {
    Alert.alert('Błąd', 'Nie udało się otworzyć pliku');
    return null;
  }

  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];

  let backup;
  try {
    const text = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.UTF8 });
    backup = JSON.parse(text);
  } catch (e) {
    Alert.alert('Błąd', 'Nieprawidłowy plik — nie można go odczytać.');
    return null;
  }

  // Support both single-trip and multi-trip backup
  const tripsToImport = backup.trips ? backup.trips : [backup];
  if (!tripsToImport[0]?.trip || !Array.isArray(tripsToImport[0]?.travelers)) {
    Alert.alert('Błąd', 'To nie jest prawidłowy plik kopii zapasowej Travel Expenses.');
    return null;
  }

  const db = await getDB();
  let lastNewTripId = null;
  let importedCount = 0;

  for (const b of tripsToImport) {
    let newTripId;
    try {
      const { trip } = b;
      const res = await db.runAsync(
        'INSERT INTO trips (name,destination,start_date,end_date,comment,default_currency) VALUES (?,?,?,?,?,?)',
        [trip.name+' (import)', trip.destination||'', trip.start_date||'', trip.end_date||'', trip.comment||'', trip.default_currency||'EUR']
      );
      newTripId = res.lastInsertRowId;
      lastNewTripId = newTripId;

      const travelerMap = {};
      for (const t of b.travelers) {
        const r = await db.runAsync('INSERT INTO travelers (trip_id,name) VALUES (?,?)', [newTripId, t.name]);
        travelerMap[t.id] = r.lastInsertRowId;
      }
      const categoryMap = {};
      for (const c of (b.categories||[])) {
        const r = await db.runAsync('INSERT INTO categories (trip_id,name,color) VALUES (?,?,?)', [newTripId, c.name, c.color||'#757575']);
        categoryMap[c.id] = r.lastInsertRowId;
      }
      const pairMap = {};
      for (const p of (b.pairs||[])) {
        const t1=travelerMap[p.traveler1_id], t2=travelerMap[p.traveler2_id];
        if (!t1||!t2) continue;
        const r = await db.runAsync('INSERT INTO pairs (trip_id,name,traveler1_id,traveler2_id) VALUES (?,?,?,?)', [newTripId,p.name,t1,t2]);
        pairMap[p.id] = r.lastInsertRowId;
      }
      for (const exp of (b.expenses||[])) {
        const newPaidBy = travelerMap[exp.paid_by];
        const newCatId  = exp.category_id ? categoryMap[exp.category_id] : null;
        if (!newPaidBy) continue;
        const r = await db.runAsync(
          'INSERT INTO expenses (trip_id,paid_by,category_id,amount,currency,amount_pln,exchange_rate,date,method,is_shared,include_in_split,comment) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
          [newTripId,newPaidBy,newCatId||null,exp.amount,exp.currency,exp.amount_pln,exp.exchange_rate,exp.date,exp.method,exp.is_shared?1:0,exp.include_in_split!==0?1:0,exp.comment||'']
        );
        for (const s of (exp.shares||[])) {
          const tvl = travelerMap[s.traveler_id];
          if (!tvl) continue;
          await db.runAsync('INSERT INTO expense_shares (expense_id,traveler_id,custom_amount) VALUES (?,?,?)', [r.lastInsertRowId,tvl,s.custom_amount??null]);
        }
      }
      for (const p of (b.payments||[])) {
        const from=travelerMap[p.from_traveler], to=travelerMap[p.to_traveler];
        if (!from||!to) continue;
        await db.runAsync('INSERT INTO payments (trip_id,from_traveler,to_traveler,amount,date,note,on_behalf_pair) VALUES (?,?,?,?,?,?,?)',
          [newTripId,from,to,p.amount,p.date,p.note||'',p.on_behalf_pair?pairMap[p.on_behalf_pair]||null:null]);
      }
      importedCount++;
    } catch (e) {
      if (newTripId) { try { await db.runAsync('DELETE FROM trips WHERE id=?',[newTripId]); } catch(_){} }
    }
  }

  if (importedCount === 0) {
    Alert.alert('Błąd importu', 'Nie udało się zaimportować żadnej podróży.');
    return null;
  }
  Alert.alert('✅ Import zakończony', 'Zaimportowano ' + importedCount + ' ' + (importedCount===1?'podróż':'podróże') + '.');
  return lastNewTripId;
};
