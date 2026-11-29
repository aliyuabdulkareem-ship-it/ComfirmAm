/**
 * OCR Service using Tesseract.js
 * Extracts NAFDAC numbers, barcodes, batch numbers, expiry dates, and manufacturer info.
 */

import Tesseract from 'tesseract.js';

export interface OCRResult {
  rawText: string;
  nafdacNumber?: string;
  barcode?: string;
  batchNumber?: string;
  expiryDate?: string;
  manufacturerName?: string;
  productName?: string;
  confidence: number;
  error?: string;
}

function preprocessImage(imageData: string): string {
  return imageData;
}

// ============================================================================
// EXTRACTION STRATEGIES
// ============================================================================

function extractNAFDACNumber(text: string): string | undefined {
  const patterns = [
    /\b([A-Z0-9]{2}-\d{4,6})\b/g,
    /\b([A-Z0-9]{2}\d{4,6})\b/g,
    /NAFDAC\s*[:#]?\s*([A-Z0-9]{2}-?\d{4,6})/gi,
    /Reg(?:istration)?\.?\s*(?:No|Number|Num)?\.?\s*[:#]?\s*([A-Z0-9]{2}-?\d{4,6})/gi,
    /NRN\s*[:#]?\s*([A-Z0-9]{2}-?\d{4,6})/gi,
  ];

  for (const pattern of patterns) {
    const matches = text.match(pattern);
    if (matches && matches.length > 0) {
      const extracted = matches[0].match(/([A-Z0-9]{2}-?\d{4,6})/);
      if (extracted) {
        let number = extracted[1];
        if (number.length >= 6 && number.length <= 8 && !number.includes('-')) {
          number = `${number.slice(0, 2)}-${number.slice(2)}`;
        }
        return number.toUpperCase();
      }
    }
  }
  return undefined;
}

function extractBarcode(text: string): string | undefined {
  const patterns = [
    /\b(\d{13})\b/g,
    /\b(\d{12})\b/g,
    /\b(\d{8})\b/g,
    /Barcode\s*[:#]?\s*(\d{8,13})/gi,
  ];

  for (const pattern of patterns) {
    const matches = text.match(pattern);
    if (matches && matches.length > 0) {
      const extracted = matches[0].match(/(\d{8,13})/);
      if (extracted) return extracted[1];
    }
  }
  return undefined;
}

// NEW: Extract Batch/Lot Number
function extractBatchNumber(text: string): string | undefined {
  // Handles: "LOT: ABC123", "Batch No: 2024-001", "L: 12345", "Lot# 998877"
  // Allows for OCR errors like '0' instead of 'O'
  const patterns = [
    /(?:LOT|Batch|L|Lot)[\s:]*#?[\s:]*([A-Z0-9\-]{4,20})/gi,
    /(?:Batch\s*No|Lot\s*No)[\s:]*\.?[\s:]*([A-Z0-9\-]{4,20})/gi,
  ];

  for (const pattern of patterns) {
    const matches = text.match(pattern);
    if (matches && matches.length > 0) {
      // Extract the actual value part
      const valMatch = matches[0].match(/([A-Z0-9\-]{4,20})$/);
      if (valMatch) {
        let batch = valMatch[1].trim();
        // Filter out noise (too short or looks like a date)
        if (batch.length >= 4 && !/^\d{2}\/\d{2,4}$/.test(batch)) {
          return batch.toUpperCase();
        }
      }
    }
  }
  return undefined;
}

// NEW: Extract Expiry Date
function extractExpiryDate(text: string): string | undefined {
  // Handles: "EXP: 12/2025", "Best before: Dec 2025", "Use by 01-2026"
  const patterns = [
    /(?:EXP|Expiry|Best\s*before|Use\s*by|Exp\.?\s*Date)[\s:]*\.?[\s:]*([A-Z0-9\/\.\-\s]{5,15})/gi,
    /(?:EXP|Expiry)[\s:]*#?[\s:]*([A-Z0-9\/\.\-\s]{5,15})/gi,
  ];

  for (const pattern of patterns) {
    const matches = text.match(pattern);
    if (matches && matches.length > 0) {
      // Extract the date part (last 5-15 chars of the match)
      const dateMatch = matches[0].match(/([A-Z0-9\/\.\-\s]{5,15})$/);
      if (dateMatch) {
        let date = dateMatch[1].trim();
        // Basic validation: must contain a number or slash
        if (/\d/.test(date) && date.length >= 5) {
          return date.toUpperCase();
        }
      }
    }
  }
  return undefined;
}

// NEW: Extract Manufacturer Name
function extractManufacturer(text: string): string | undefined {
  // Handles: "Manufactured by: Company Name", "Mfd by: XYZ Ltd"
  const patterns = [
    /(?:Manufactured\s*by|Distributed\s*by|Mfd\s*by|Made\s*by|Produced\s*by)[\s:]*(.{10,50})/gi,
  ];

  for (const pattern of patterns) {
    const matches = text.match(pattern);
    if (matches && matches.length > 0) {
      const nameMatch = matches[0].match(/(?:Manufactured\s*by|Distributed\s*by|Mfd\s*by|Made\s*by|Produced\s*by)[\s:]*(.{10,50})/i);
      if (nameMatch) {
        let name = nameMatch[1].trim();
        // Clean up trailing punctuation or newlines
        name = name.replace(/[.\n\r]+$/, '').trim();
        if (name.length >= 5) return name;
      }
    }
  }
  return undefined;
}

// ============================================================================
// MAIN EXTRACTION FUNCTION
// ============================================================================

export async function extractFromImage(imageData: string): Promise<OCRResult> {
  try {
    console.log('[OCR] Starting text extraction...');
    const processedImage = preprocessImage(imageData);

    const result = await Tesseract.recognize(processedImage, 'eng', {
      logger: (m) => {
        if (m.status === 'recognizing text') {
          console.log(`[OCR] Progress: ${Math.round(m.progress * 100)}%`);
        }
      }
    });

    const rawText = result.data.text;
    const confidence = result.data.confidence;

    console.log('[OCR] Extraction complete. Confidence:', confidence);
    console.log('[OCR] Raw text (first 300 chars):', rawText.substring(0, 300));

    // Run all extraction strategies
    const nafdacNumber = extractNAFDACNumber(rawText);
    const barcode = extractBarcode(rawText);
    const batchNumber = extractBatchNumber(rawText);
    const expiryDate = extractExpiryDate(rawText);
    const manufacturerName = extractManufacturer(rawText);

    console.log('[OCR] Found -> NAFDAC:', nafdacNumber, '| Barcode:', barcode, '| Batch:', batchNumber, '| Exp:', expiryDate);

    // Try to extract product name (first meaningful line)
    const lines = rawText.split('\n').filter(line => line.trim().length > 5 && line.trim().length < 50);
    const productName = lines.length > 0 ? lines[0].trim() : undefined;

    return {
      rawText,
      nafdacNumber,
      barcode,
      batchNumber,
      expiryDate,
      manufacturerName,
      productName,
      confidence
    };
  } catch (error) {
    console.error('[OCR] Error:', error);
    return {
      rawText: '',
      confidence: 0,
      error: error instanceof Error ? error.message : 'Unknown OCR error'
    };
  }
}

export function validateNafdacFormat(nafdacNumber: string): boolean {
  const pattern = /^[A-Z0-9]{2}-\d{4,6}$/;
  return pattern.test(nafdacNumber);
}

export function validateBarcodeFormat(barcode: string): boolean {
  return /^\d{12,13}$/.test(barcode);
}
