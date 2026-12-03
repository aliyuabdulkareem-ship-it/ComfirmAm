export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { imageBase64 } = req.body;
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    console.error('GEMINI_API_KEY is missing in Vercel Environment Variables');
    return res.status(500).json({ 
      success: false, 
      error: 'AI Service unavailable: API Key not configured. Add GEMINI_API_KEY to Vercel env vars.' 
    });
  }

  if (!imageBase64) {
    return res.status(400).json({ success: false, error: 'Image data required' });
  }

  try {
    const base64Data = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;

    const prompt = `Analyze this product image and return JSON ONLY:
{
  "productName": "Brand and Product Name",
  "brand": "Manufacturer",
  "genuineFeatures": ["Feature 1", "Feature 2"],
  "redFlags": ["Flag 1", "Flag 2"],
  "verificationTips": ["Tip 1", "Tip 2"],
  "confidence": "high/medium/low"
}`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { inline_data: { mime_type: 'image/jpeg', data: base64Data } },
              { text: prompt }
            ]
          }],
          generationConfig: { temperature: 0.4, maxOutputTokens: 1024 },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      console.error('Gemini API Error:', errText);
      return res.status(502).json({ success: false, error: 'Gemini API request failed' });
    }

    const data = await response.json();
    const textResponse = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!textResponse) {
      return res.status(500).json({ success: false, error: 'No response from Gemini' });
    }

    let analysis;
    try {
      const jsonMatch = textResponse.match(/\{[\s\S]*\}/);
      analysis = JSON.parse(jsonMatch ? jsonMatch[0] : textResponse);
    } catch (e) {
      analysis = {
        productName: 'Unknown',
        brand: 'Unknown',
        genuineFeatures: ['Analysis parsing failed'],
        redFlags: ['Response parsing failed'],
        verificationTips: ['Try manual verification'],
        confidence: 'low',
      };
    }

    return res.status(200).json({ success: true, analysis });
  } catch (error) {
    console.error('Server Error:', error);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
