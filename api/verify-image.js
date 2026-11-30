/**
 * Gemini AI Vision Analysis for Product Verification
 * POST /api/verify-image
 * Body: { imageBase64: "data:image/jpeg;base64,..." }
 */

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { imageBase64 } = req.body;
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return res.status(500).json({ error: 'Gemini API key not configured' });
  }

  if (!imageBase64) {
    return res.status(400).json({ error: 'Image data required' });
  }

  try {
    // Extract base64 data (remove data:image/jpeg;base64, prefix)
    const base64Data = imageBase64.split(',')[1] || imageBase64;

    const prompt = `You are a product authentication expert for Nigerian consumer goods. Analyze this product image and provide:

1. **Product Identification**: What product is this? (brand, type, variant)
2. **Genuine Product Features**: Describe what the ORIGINAL/AUTHENTIC version should look like:
   - Packaging colors and design
   - Logo placement and quality
   - Text clarity and fonts
   - Security features (holograms, seals, etc.)
3. **Red Flags to Check**: List 3-5 specific things that would indicate this is counterfeit:
   - Common fake indicators for this product type
   - What to look for on the packaging
   - Quality differences
4. **Verification Tips**: How can the user verify this is genuine? (NAFDAC number location, barcode check, etc.)

Format your response as JSON:
{
  "productName": "string",
  "brand": "string",
  "genuineFeatures": ["feature1", "feature2", ...],
  "redFlags": ["flag1", "flag2", ...],
  "verificationTips": ["tip1", "tip2", ...],
  "confidence": "high/medium/low"
}`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  inline_data: {
                    mime_type: 'image/jpeg',
                    data: base64Data,
                  },
                },
                {
                  text: prompt,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 1024,
          },
        }),
      }
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.error('Gemini API error:', errorData);
      return res.status(502).json({ error: 'Gemini API request failed' });
    }

    const data = await response.json();
    const textResponse = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!textResponse) {
      return res.status(500).json({ error: 'No response from Gemini' });
    }

    // Parse JSON from response (Gemini sometimes wraps it in markdown)
    let analysis;
    try {
      const jsonMatch = textResponse.match(/\{[\s\S]*\}/);
      analysis = JSON.parse(jsonMatch ? jsonMatch[0] : textResponse);
    } catch (e) {
      // If JSON parsing fails, return raw text
      analysis = {
        productName: 'Unknown',
        brand: 'Unknown',
        genuineFeatures: ['Response parsing failed'],
        redFlags: ['Response parsing failed'],
        verificationTips: ['Try manual verification'],
        confidence: 'low',
        rawResponse: textResponse,
      };
    }

    return res.status(200).json({ success: true, analysis });
  } catch (error) {
    console.error('Gemini verification error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
