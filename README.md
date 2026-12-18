# SnapLog PWA Starter

A lightweight Progressive Web App for food photo logging on Android (Pixel) and iOS (iPhone).

## Files Included
- `index.html` – Main UI, camera capture input, daily totals
- `app.js` – Client-side image compression, API call, localStorage logging
- `manifest.json` – PWA configuration for Android and iOS home screen installation
- `sw.js` – Minimal service worker
- `icon-192.png` & `icon-512.png` – Placeholder app icons

## Deploying to GitHub Pages
1. Create a new repository on GitHub and upload all files from this folder.
2. Go to **Settings > Pages**.
3. Under **Source**, select your main branch (`main` / `root`) and click **Save**.
4. Open the published URL on your Pixel (Chrome: *Install App*) or iPhone (Safari: *Share > Add to Home Screen*).

## Connecting Your AI API
Replace `API_ENDPOINT` in `app.js` with your Cloudflare Worker or serverless proxy URL so your Gemini API key stays private.

Example prompt for your backend proxy:
```text
You are an expert nutritionist. Analyze the attached food photo and any accompanying user note.
User note: "${note}"

Estimate portion sizes realistically in grams. Account for hidden fats, oils, and sauces mentioned in the note or visibly present.
Return ONLY valid JSON matching this exact schema (no markdown code blocks, no extra text):
{
  "meal_name": "Short descriptive title",
  "items": [
    { "name": "Item name", "estimated_grams": 150, "calories": 250 }
  ],
  "total_calories": 0,
  "protein_g": 0,
  "carbs_g": 0,
  "fat_g": 0,
  "confidence": "high | medium | low"
}
```
