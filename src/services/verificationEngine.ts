/**
 * Multi-Source Verification Engine (v2.0 - Optimized)
 * 
 * Coordinates verification across multiple data sources:
 * 1. NAFDAC Greenbook (Direct Serverless Proxy)
 * 2. EMDEX API (Pharmaceuticals)
 * 3. Open Food Facts API (Free, food/beverages)
 * 4. Open Beauty Facts API (Free, cosmetics)
 * 5. Free Global Barcode API (No API key required)
 * 6. Community Reports (Internal user-reported flags)
 */

import { lookupByBarcode } from './openFoodFacts';
import { lookupBeautyByBarcode } from './openBeautyFactsService';
import { verifyByNafdac as searchEMDEXAPI } from './emdexService';

// ============================================================================
// TYPES
// ============================================================================

export type VerificationStatus = 'safe' | 'warning' | 'counterfeit' | 'pending';
export type ProductCategory = 'pharmaceutical' | 'cosmetics' | 'food' | 'beverage' | 'water' | 'household' | 'other';

export interface NafdacProduct {
  nrn: string;
  productName: string;
  activeIngredients: string;
  ingredientSynonym?: string;
  category: string;
  categoryId?: number | null;
  form: string;
  route: string;
  strength: string;
  applicant: string;
  approvalDate: string;
  status: string;
}

export interface SourceResult {
  id: string;
  name: string;
  status: 'found' | 'not_found' | 'error' | 'skipped';
  confidence: number;
  productName?: string;
  manufacturer?: string;
  category?: string;
  details?: string;
  error?: string;
  icon: string;
  nafdacProduct?: NafdacProduct;
  productDetails?: Record<string, string>;
}

export interface VerificationInput {
  nafdacNumber?: string;
  barcode?: string;
  productName?: string;
  batchNumber?: string;
  expiryDate?: string;
  ocrManufacturer?: string;
}

export interface VerificationResult {
  overallStatus: VerificationStatus;
  overallConfidence: number;
  productName?: string;
  manufacturer?: string;
  category?: ProductCategory;
  nafdacNumber?: string;
  barcode?: string;
  batchNumber?: string;
  expiryDate?: string;
  ocrManufacturer?: string;
  sources: SourceResult[];
  timestamp: Date;
  recommendations: string[];
  details: {
    nafdacFormatValid: boolean;
    nafdacPrefixCategory?: string;
    sourcesChecked: number;
    sourcesFound: number;
    crossReferenceMatch: boolean;
  };
}

// ============================================================================
// NAFDAC FORMAT VALIDATION
// ============================================================================

const NAFDAC_PREFIX_MAP: Record<string, { category: string; label: string }> = {
  'A0': { category: 'chemicals', label: 'Chemicals' },
  '00': { category: 'chemicals', label: 'Chemicals' },
  'A1': { category: 'food', label: 'Food Products' },
  '01': { category: 'food', label: 'Food Products' },
  'A2': { category: 'water', label: 'Packaged Water' },
  '02': { category: 'water', label: 'Packaged Water' },
  'A3': { category: 'medical_devices', label: 'Medical Devices' },
  '03': { category: 'medical_devices', label: 'Medical Devices' },
  'A4': { category: 'pharmaceutical', label: 'Drugs (Local)' },
  '04': { category: 'pharmaceutical', label: 'Drugs (Local)' },
  'A5': { category: 'cosmetics', label: 'Cosmetics' },
  '05': { category: 'cosmetics', label: 'Cosmetics' },
  'A6': { category: 'household', label: 'Detergents/Insecticides' },
  '06': { category: 'household', label: 'Detergents/Insecticides' },
  'A7': { category: 'herbals', label: 'Herbals/Nutraceuticals' },
  '07': { category: 'herbals', label: 'Herbals/Nutraceuticals' },
  'B4': { category: 'pharmaceutical', label: 'Drugs (Imported)' },
  'C4': { category: 'cosmetics', label: 'Cosmetics' },
};

export function validateNafdacFormat(nafdacNumber: string): {
  valid: boolean;
  normalized: string;
  prefix?: string;
  category?: string;
  categoryLabel?: string;
} {
  if (!nafdacNumber) return { valid: false, normalized: '' };
  const cleaned = nafdacNumber.trim().toUpperCase().replace(/\s+/g, '');
  const match = cleaned.match(/^([A-Z0-9]{2})-?(\d{4,8})$/);
  if (!match) return { valid: false, normalized: cleaned };

  const prefix = match[1];
  const prefixInfo = NAFDAC_PREFIX_MAP[prefix];

  return {
    valid: true,
    normalized: cleaned.includes('-') ? cleaned : `${prefix}-${match[2]}`,
    prefix,
    category: prefixInfo?.category,
    categoryLabel: prefixInfo?.label || 'Unknown Category'
  };
}

// ============================================================================
// SOURCE VERIFICATION FUNCTIONS
// ============================================================================

async function verifyNafdacGreenbook(nafdacNumber: string): Promise<SourceResult> {
  try {
    const response = await fetch(`/api/verify-nafdac?number=${encodeURIComponent(nafdacNumber)}`, {
      signal: AbortSignal.timeout(10000)
    });
    
    if (!response.ok) {
      return {
        id: 'nafdac_greenbook',
        name: 'NAFDAC Registry',
        status: 'not_found',
        confidence: 0,
        details: 'Product not found in NAFDAC registry',
        icon: '🏛️'
      };
    }

    const data = await response.json();
    if (data.found && data.product) {
      const p = data.product as NafdacProduct;
      const statusLower = (p.status || '').toLowerCase();
      const isExpired = statusLower.includes('expired') || statusLower.includes('revoked') || statusLower.includes('cancelled');
      const isOngoing = statusLower.includes('ongoing') || statusLower.includes('renewal');

      return {
        id: 'nafdac_greenbook',
        name: 'NAFDAC Greenbook',
        status: 'found',
        confidence: isExpired ? 30 : isOngoing ? 70 : 95,
        productName: p.productName,
        manufacturer: p.applicant,
        category: p.category,
        details: `Verified on NAFDAC Greenbook. Status: ${p.status || 'Active'}`,
        icon: '🏛️',
        nafdacProduct: p,
        productDetails: {
          'NAFDAC Reg. No.': p.nrn,
          'Product Name': p.productName,
          'Active Ingredients': p.activeIngredients,
          ...(p.ingredientSynonym ? { 'Synonym': p.ingredientSynonym } : {}),
          'Product Category': p.category,
          'Dosage Form': p.form,
          'Route of Admin.': p.route,
          'Strength': p.strength,
          'Applicant / Manufacturer': p.applicant,
          'Approval Date': p.approvalDate,
          'Status': p.status || 'Unknown',
        },
      };
    }
    
    return {
      id: 'nafdac_greenbook',
      name: 'NAFDAC Greenbook',
      status: 'not_found',
      confidence: 0,
      details: data.error || 'Product not found in NAFDAC Greenbook',
      icon: '🏛️'
    };
  } catch (error) {
    return {
      id: 'nafdac_greenbook',
      name: 'NAFDAC Registry',
      status: 'error',
      confidence: 0,
      error: error instanceof Error ? error.message : 'Network error',
      details: 'Could not reach NAFDAC registry',
      icon: '🏛️'
    };
  }
}

async function verifyEMDEXSource(nafdacNumber: string): Promise<SourceResult> {
  try {
    const result = await searchEMDEXAPI(nafdacNumber);
    if (result.found && result.product) {
      return {
        id: 'emdex',
        name: 'EMDEX (Pharma)',
        status: 'found',
        confidence: result.confidence,
        productName: result.product.brandName,
        manufacturer: result.product.manufacturer,
        category: 'pharmaceutical',
        details: `Verified in EMDEX: ${result.product.brandName} (${result.product.genericName})`,
        icon: '💊',
        productDetails: {
          'Brand Name': result.product.brandName,
          'Generic Name': result.product.genericName,
          'Manufacturer': result.product.manufacturer,
          'NAFDAC Number': result.product.nafdacNumber,
          'Dosage Form': result.product.dosageForm,
          'Strength': result.product.strength,
          'Category': result.product.category,
          'Status': result.product.status,
        },
      };
    }
    return {
      id: 'emdex',
      name: 'EMDEX (Pharma)',
      status: 'not_found',
      confidence: 0,
      details: result.error || 'Product not found in EMDEX database',
      icon: '💊'
    };
  } catch (error) {
    return {
      id: 'emdex',
      name: 'EMDEX (Pharma)',
      status: 'error',
      confidence: 0,
      error: error instanceof Error ? error.message : 'Network error',
      icon: '💊'
    };
  }
}

async function verifyFreeBarcodeAPI(barcode: string): Promise<SourceResult> {
  try {
    // barcodeapi.org is free and doesn't require an API key for basic lookups
    const response = await fetch(`https://api.barcodeapi.org/v1/${barcode}`, {
      signal: AbortSignal.timeout(5000)
    });
    
    if (!response.ok) {
      return { id: 'free_barcode_api', name: 'Global Barcode DB', status: 'skipped', confidence: 0, details: 'Service unavailable', icon: '🌐' };
    }

    const data = await response.json();
    if (data && data.length > 0 && data[0].product) {
      const product = data[0].product;
      return {
        id: 'free_barcode_api',
        name: 'Global Barcode DB',
        status: 'found',
        confidence: 75,
        productName: product.name,
        manufacturer: product.brand || 'Unknown',
        category: 'other',
        details: `Found: ${product.name}`,
        icon: '🌐',
        productDetails: {
          'Product Name': product.name || 'Unknown',
          'Brand': product.brand || 'Unknown',
          'Category': product.category || 'N/A',
          'Barcode': barcode,
        }
      };
    }
    
    return { id: 'free_barcode_api', name: 'Global Barcode DB', status: 'not_found', confidence: 0, details: 'Barcode not found in free global database', icon: '🌐' };
  } catch (error) {
    return { id: 'free_barcode_api', name: 'Global Barcode DB', status: 'error', confidence: 0, error: 'Network error', icon: '🌐' };
  }
}

async function checkCommunityReports(nafdacNumber?: string): Promise<SourceResult> {
  if (!nafdacNumber) {
    return { id: 'community_reports', name: 'Community Alerts', status: 'skipped', confidence: 0, details: 'No NAFDAC number provided for community check.', icon: '🛡️' };
  }
  try {
    const response = await fetch(`/api/check-reports?nafdac=${encodeURIComponent(nafdacNumber)}`, {
      signal: AbortSignal.timeout(5000)
    });
    
    if (!response.ok) throw new Error('API failed');
    const data = await response.json();

    if (data.reportCount > 0) {
      return {
        id: 'community_reports',
        name: 'Community Alerts',
        status: 'found', 
        confidence: 30, 
        details: `⚠️ ${data.reportCount} user(s) have reported this NAFDAC number as suspicious.`,
        icon: '🚨',
        productDetails: {
          'Alert Level': data.reportCount >= 3 ? 'HIGH RISK' : 'MODERATE',
          'Total Reports': data.reportCount.toString(),
          'Last Reported': data.lastReportDate ? new Date(data.lastReportDate).toLocaleDateString() : 'Recently',
        }
      };
    }

    return {
      id: 'community_reports',
      name: 'Community Alerts',
      status: 'not_found', 
      confidence: 100,
      details: '✅ No community reports filed against this product.',
      icon: '🛡️'
    };
  } catch (error) {
    return {
      id: 'community_reports',
      name: 'Community Alerts',
      status: 'skipped',
      confidence: 0,
      details: 'Could not check community reports.',
      icon: '🛡️'
    };
  }
}

// ============================================================================
// MAIN VERIFICATION ENGINE
// ============================================================================

export async function runMultiSourceVerification(
  input: VerificationInput,
  onProgress?: (stage: string, source: string) => void
): Promise<VerificationResult> {
  const sources: SourceResult[] = [];
  let productName: string | undefined;
  let manufacturer: string | undefined;
  let category: ProductCategory | undefined;

  // Step 1: Validate NAFDAC format
  let nafdacFormatValid = false;
  let nafdacPrefixCategory: string | undefined;
  
  if (input.nafdacNumber) {
    const validation = validateNafdacFormat(input.nafdacNumber);
    nafdacFormatValid = validation.valid;
    nafdacPrefixCategory = validation.categoryLabel;
    
    sources.push({
      id: 'nafdac_format',
      name: 'NAFDAC Format',
      status: validation.valid ? 'found' : 'not_found',
      confidence: validation.valid ? 70 : 0,
      details: validation.valid 
        ? `Valid NAFDAC format. Category: ${validation.categoryLabel}`
        : 'Invalid NAFDAC number format. Should be like: A4-0123 or 04-1234',
      icon: '🔢'
    });
  }

  // Step 2: Check NAFDAC Greenbook (Direct)
  if (input.nafdacNumber) {
    onProgress?.('verifying', 'NAFDAC Registry');
    const nafdacResult = await verifyNafdacGreenbook(input.nafdacNumber);
    sources.push(nafdacResult);
    
    if (nafdacResult.status === 'found') {
      productName = productName || nafdacResult.productName;
      manufacturer = manufacturer || nafdacResult.manufacturer;
      if (nafdacResult.category) category = nafdacResult.category as ProductCategory;
    }
  }

  // Step 3: Check EMDEX (for pharmaceuticals only)
  if (input.nafdacNumber && nafdacPrefixCategory?.toLowerCase().includes('pharma')) {
    onProgress?.('verifying', 'EMDEX Pharma Database');
    const emdexResult = await verifyEMDEXSource(input.nafdacNumber);
    sources.push(emdexResult);
    
    if (emdexResult.status === 'found') {
      productName = productName || emdexResult.productName;
      manufacturer = manufacturer || emdexResult.manufacturer;
      category = 'pharmaceutical';
    }
  }

  // Step 4: Check Open Food Facts (via barcode)
  if (input.barcode) {
    onProgress?.('verifying', 'Open Food Facts');
    const offResult = await lookupByBarcode(input.barcode);
    sources.push({
      id: 'open_food_facts',
      name: 'Open Food Facts',
      status: offResult.found ? 'found' : 'not_found',
      confidence: offResult.confidence,
      productName: offResult.product?.product_name,
      manufacturer: offResult.product?.brands,
      category: offResult.product?.categories?.includes('beverage') ? 'beverage' : 
                offResult.product?.categories?.includes('water') ? 'water' : 'food',
      details: offResult.found 
        ? `Found: ${offResult.product?.product_name} by ${offResult.product?.brands || 'Unknown'}`
        : offResult.error || 'Product not in Open Food Facts database',
      icon: '🥫',
      ...(offResult.found && offResult.product ? {
        productDetails: {
          'Product Name': offResult.product.product_name || 'Unknown',
          'Brands': offResult.product.brands || 'Unknown',
          'Categories': offResult.product.categories || 'N/A',
          'Countries': offResult.product.countries || 'N/A',
          'Manufacturing Places': offResult.product.manufacturing_places || 'N/A',
          'Ingredients': offResult.product.ingredients_text || 'N/A',
          'Quantity': offResult.product.quantity || 'N/A',
          'Labels': offResult.product.labels || 'N/A',
          'Barcode': input.barcode,
        }
      } : {}),
    });
    if (offResult.found && offResult.product) {
      productName = productName || offResult.product.product_name;
      manufacturer = manufacturer || offResult.product.brands;
    }
  }

  // Step 5: Check Open Beauty Facts (for cosmetics)
  if (input.barcode) {
    onProgress?.('verifying', 'Open Beauty Facts');
    const obfResult = await lookupBeautyByBarcode(input.barcode);
    sources.push({
      id: 'open_beauty_facts',
      name: 'Open Beauty Facts',
      status: obfResult.found ? 'found' : 'not_found',
      confidence: obfResult.confidence,
      productName: obfResult.product?.product_name,
      manufacturer: obfResult.product?.brands,
      category: 'cosmetics',
      details: obfResult.found 
        ? `Found: ${obfResult.product?.product_name} by ${obfResult.product?.brands || 'Unknown'}`
        : obfResult.error || 'Product not in Open Beauty Facts database',
      icon: '💄',
      ...(obfResult.found && obfResult.product ? {
        productDetails: {
          'Product Name': obfResult.product.product_name || 'Unknown',
          'Brands': obfResult.product.brands || 'Unknown',
          'Categories': obfResult.product.categories || 'N/A',
          'Countries': obfResult.product.countries || 'N/A',
          'Ingredients': obfResult.product.ingredients_text || 'N/A',
          'Quantity': obfResult.product.quantity || 'N/A',
          'Barcode': input.barcode,
        }
      } : {}),
    });
    if (obfResult.found && obfResult.product) {
      productName = productName || obfResult.product.product_name;
      manufacturer = manufacturer || obfResult.product.brands;
      category = 'cosmetics';
    }
  }

  // Step 6: Check Free Global Barcode API (Fallback)
  if (input.barcode) {
    onProgress?.('verifying', 'Global Barcode DB');
    const freeBarcodeResult = await verifyFreeBarcodeAPI(input.barcode);
    sources.push(freeBarcodeResult);
    if (freeBarcodeResult.status === 'found') {
      productName = productName || freeBarcodeResult.productName;
      manufacturer = manufacturer || freeBarcodeResult.manufacturer;
    }
  }

  // Step 7: Check Community Reports (Internal)
  if (input.nafdacNumber) {
    onProgress?.('verifying', 'Community Alerts');
    const communityResult = await checkCommunityReports(input.nafdacNumber);
    sources.push(communityResult);
  }

  // Step 8: Calculate overall result
  const sourcesChecked = sources.filter(s => s.status !== 'skipped').length;
  const sourcesFound = sources.filter(s => s.status === 'found' && s.id !== 'community_reports').length; // Don't count community alerts as a "positive" find
  
  const productNames = sources
    .filter(s => s.status === 'found' && s.productName && s.id !== 'community_reports')
    .map(s => s.productName?.toLowerCase().trim());
  const crossReferenceMatch = productNames.length >= 2 && productNames.every(name => name === productNames[0]);

  let overallStatus: VerificationStatus = 'pending';
  let overallConfidence: number = 30;

  // Logic: If community flagged, immediately downgrade to warning/counterfeit
  const communityAlert = sources.find(s => s.id === 'community_reports' && s.status === 'found');
  const isCommunityFlagged = !!communityAlert;

  if (isCommunityFlagged) {
    if ((communityAlert.productDetails?.['Alert Level'] as string) === 'HIGH RISK') {
      overallStatus = 'counterfeit';
      overallConfidence = 80;
    } else {
      overallStatus = 'warning';
      overallConfidence = 50;
    }
  } else if (sourcesFound === 0 && sourcesChecked > 0) {
    if (nafdacFormatValid) {
      overallStatus = 'warning';
      overallConfidence = 40;
    } else {
      overallStatus = 'counterfeit';
      overallConfidence = 70;
    }
  } else if (sourcesFound === 1) {
    overallStatus = 'warning';
    overallConfidence = 55;
  } else if (sourcesFound >= 2) {
    overallStatus = 'safe';
    overallConfidence = crossReferenceMatch ? 90 : 75;
  }

  // Boost confidence if NAFDAC direct match is found
  if (nafdacFormatValid && sources.some(s => s.id === 'nafdac_greenbook' && s.status === 'found')) {
    overallStatus = 'safe';
    overallConfidence = Math.max(overallConfidence, 85);
  }

  const recommendations = generateRecommendations(overallStatus, sources, nafdacFormatValid, isCommunityFlagged);

  return {
    overallStatus,
    overallConfidence,
    productName,
    manufacturer,
    category,
    nafdacNumber: input.nafdacNumber,
    barcode: input.barcode,
    batchNumber: input.batchNumber,
    expiryDate: input.expiryDate,
    ocrManufacturer: input.ocrManufacturer,
    sources,
    timestamp: new Date(),
    recommendations,
    details: {
      nafdacFormatValid,
      nafdacPrefixCategory,
      sourcesChecked,
      sourcesFound,
      crossReferenceMatch
    }
  };
}

function generateRecommendations(
  status: VerificationStatus,
  sources: SourceResult[],
  nafdacFormatValid: boolean,
  isCommunityFlagged: boolean
): string[] {
  const recommendations: string[] = [];

  if (isCommunityFlagged) {
    recommendations.push('🚨 COMMUNITY ALERT: Users have reported this product as suspicious.');
    recommendations.push('Exercise extreme caution. Verify physical security features (holograms, batch stamps).');
    recommendations.push('Report to NAFDAC immediately if you suspect counterfeit: 0800-NAFDAC-1');
  } else if (status === 'safe') {
    recommendations.push('✅ This product has been verified across multiple trusted sources.');
    recommendations.push('The product details match across databases, indicating authenticity.');
    recommendations.push('Always purchase from authorized dealers and reputable stores.');
  } else if (status === 'warning') {
    recommendations.push('⚠️ Limited verification data available for this product.');
    recommendations.push('This does NOT necessarily mean the product is fake.');
    recommendations.push('Many legitimate Nigerian products are not yet in global databases.');
    if (!nafdacFormatValid) {
      recommendations.push('The NAFDAC number format appears incorrect. Double-check the packaging.');
    }
    recommendations.push('For additional verification, visit: registration.nafdac.gov.ng');
  } else if (status === 'counterfeit') {
    recommendations.push('🚨 HIGH RISK: This product shows strong signs of being counterfeit.');
    recommendations.push('DO NOT USE or consume this product.');
    recommendations.push('Report immediately to NAFDAC: 0800-NAFDAC-1 (0800-6233-221)');
    recommendations.push('If already consumed and feeling unwell, seek medical attention immediately.');
  } else {
    recommendations.push('Unable to fully verify this product with current data.');
    recommendations.push('Try scanning the barcode instead of entering the NAFDAC number.');
  }

  return recommendations;
}
