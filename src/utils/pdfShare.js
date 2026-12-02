// src/utils/pdfShare.js — turn an HTML string into a PDF file and open the share / save sheet.
import { Platform } from 'react-native';
import RNHTMLtoPDF from 'react-native-html-to-pdf';
import Share from 'react-native-share';

/**
 * @param {string} html       full HTML (inline CSS)
 * @param {string} fileName   without extension
 * @param {{ width?: number, height?: number, title?: string }} opts  page size in points
 */
export async function htmlToPdfAndShare(html, fileName, opts = {}) {
  const safe = String(fileName || 'document').replace(/[^\w.-]/g, '_').replace(/\.pdf$/i, '');
  const { filePath } = await RNHTMLtoPDF.convert({
    html,
    fileName: safe,
    base64: false,
    ...(opts.width ? { width: opts.width } : {}),
    ...(opts.height ? { height: opts.height } : {}),
  });
  const url = Platform.OS === 'android' ? `file://${filePath}` : filePath;
  await Share.open({
    url, type: 'application/pdf', filename: safe, title: opts.title || safe, failOnCancel: false,
  });
  return filePath;
}
