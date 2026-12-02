// src/utils/stoneImport.js
//
// One-time import of the sheets and ledger payments that were saved only on this phone by older
// versions of the app. The server de-duplicates by the old id, so running it twice (or on two
// phones that hold copies of the same data) never creates duplicates. The original data on the
// phone is NOT deleted or changed; it is only marked as imported.
import { purchaseLedgerService } from '../services/purchaseLedgerService';
import { stoneLocalStore } from '../services/stoneLocalStore';
import { stoneService } from '../services/stoneService';

export async function pendingLocalData(userId) {
  const p = await stoneLocalStore.pending(userId);
  return { sheets: p.sheets.length, payments: p.payments.length };
}

/**
 * @returns {Promise<{ sheets: {created:number, existing:number, failed:object[]}, payments: {created:number, existing:number, failed:object[]}, warnings: object[] }>}
 */
export async function importLocalData(userId) {
  const pending = await stoneLocalStore.pending(userId);
  const sheets = pending.sheets.length ? await stoneService.importLocal(pending.sheets) : { created: [], existing: [], failed: [], warnings: [] };
  // Payments after sheets, so a payment can be linked to its (just imported) purchase sheet.
  const payments = pending.payments.length ? await purchaseLedgerService.importLocal(pending.payments) : { created: 0, existing: 0, failed: [] };
  const failedPay = new Set(payments.failed.map(f => f.id));
  await stoneLocalStore.markImported(userId, {
    sheets: [...sheets.created, ...sheets.existing].map(s => s.id),
    payments: pending.payments.map(p => p.id).filter(id => !failedPay.has(id)),
  });
  return {
    sheets: { created: sheets.created.length, existing: sheets.existing.length, failed: sheets.failed },
    payments: { created: payments.created, existing: payments.existing, failed: payments.failed },
    warnings: sheets.warnings,
  };
}
