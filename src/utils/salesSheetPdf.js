// src/utils/salesSheetPdf.js — build the A4 PDF of a saved sales sheet and open the share / print sheet.
import { companyService } from '../services/companyService';
import { htmlToPdfAndShare } from './pdfShare';
import { A4_PAGE, buildSalesSheetHtml } from './salesSheetHtml';

export async function shareSalesSheetPdf(sheet) {
  // Company details come from the backend; if they cannot be loaded the PDF would have no letterhead.
  const company = await companyService.profile();
  const html = buildSalesSheetHtml(sheet, company);
  const name = `Sales-Sheet-${sheet.sheetNo || sheet.id || 'sheet'}`;
  return htmlToPdfAndShare(html, name, { ...A4_PAGE, title: `Sales Sheet ${sheet.sheetNo || ''}`.trim() });
}
