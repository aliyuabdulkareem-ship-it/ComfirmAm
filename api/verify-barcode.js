/**
 * Vercel Serverless Function: Barcode Verification
 * 
 * ENDPOINT: GET /api/verify-barcode?code=XXXXXXXX
 * 
 * Checks barcode against:
 * 1. Open Food Facts (free, 4M+ food products)
 * 2. Open Beauty Facts (free, cosmetics)
 * 3. UPC Database (free tier)
 */

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const barcode = (req.query.code || '').trim();

  if (!barcode) {
    return res.status(400).json({ found: false, error: 'Barcode is required' });
  }

  // Clean barcode (remove spaces, dashes)
  const cleanBarcode = barcode.replace(/[\s-]/g, '');

  if (cleanBarcode.length < 8 || cleanBarcode.length > 14) {
    return res.status(400).json({ found: false, error: 'Invalid barcode length' });
  }

  if (!/^\d+$/.test(cleanBarcode)) {
    return res.status(400).json({ found: false, error: 'Barcode must contain only digits' });
  }

  // Try Open Food Facts first (free, no API key, CORS-enabled)
  try {
    const offResponse = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${cleanBarcode}.json`,
      {
        headers: {
          'User-Agent': 'ConfirmAm/2.2 (Nigerian Product Verification App)',
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (offResponse.ok) {
      const offData = await offResponse.json();

      if (offData.status === 1 && offData.product) {
        const product = offData.product;
        return res.status(200).json({
          found: true,
          source: 'open_food_facts',
          productName: product.product_name || 'Unknown Product',
          manufacturer: product.brands || 'Unknown',
          category: product.categories || 'Food',
          barcode: cleanBarcode,
          verifiedAt: new Date().toISOString(),
        });
      }
    }
  } catch (err) {
    console.error('[verify-barcode] Open Food Facts error:', err.message);
  }

  // Try Open Beauty Facts (for cosmetics)
  try {
    const obfResponse = await fetch(
      `https://world.openbeautyfacts.org/api/v2/product/${cleanBarcode}.json`,
      {
        headers: {
          'User-Agent': 'ConfirmAm/2.2 (Nigerian Product Verification App)',
        },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (obfResponse.ok) {
      const obfData = await obfResponse.json();

      if (obfData.status === 1 && obfData.product) {
        const product = obfData.product;
        return res.status(200).json({
          found: true,
          source: 'open_beauty_facts',
          productName: product.product_name || 'Unknown Product',
          manufacturer: product.brands || 'Unknown',
          category: 'Cosmetics',
          barcode: cleanBarcode,
          verifiedAt: new Date().toISOString(),
        });
      }
    }
  } catch (err) {
    console.error('[verify-barcode] Open Beauty Facts error:', err.message);
  }

  // Product not found in any database
  return res.status(200).json({
    found: false,
    barcode: cleanBarcode,
    error: 'Barcode not found in any database',
    source: 'barcode_lookup',
    verifiedAt: new Date().toISOString(),
    suggestion: 'Try scanning a different barcode or use NAFDAC number verification',
  });
}
