// Vercel Serverless Function — /api/convert
// POST { code, template } → { loadstring, method, note }

const DEFAULT_TEMPLATE = 'loadstring(game:HttpGet("{{URL}}", true))()';
const MARAWAN_MARK = '-- marawan';

async function uploadPasteRs(code) {
  try {
    const r = await fetch('https://paste.rs/', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: code,
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) {
      const url = (await r.text()).trim();
      if (
        /^https?:\/\//i.test(url) &&
        !url.includes('\n') &&
        !url.includes('<')
      ) {
        return { url, service: 'paste.rs' };
      }
    }
  } catch (e) {
    console.error('[paste.rs]', e.message);
  }
  return null;
}

async function uploadDpaste(code) {
  try {
    const r = await fetch('https://dpaste.com/api/v2/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        content: code,
        syntax: 'lua',
        expiry_days: '365',
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) {
      let url = (await r.text()).trim();
      if (/^https?:\/\//i.test(url)) {
        if (!url.endsWith('.txt')) url += '.txt';
        return { url, service: 'dpaste.com' };
      }
    }
  } catch (e) {
    console.error('[dpaste.com]', e.message);
  }
  return null;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
  const code = body.code || '';
  const template = (body.template || '').trim() || DEFAULT_TEMPLATE;

  if (!code.trim()) {
    return res.status(400).json({ error: 'Please enter Lua code first' });
  }
  if (!template.includes('{{URL}}')) {
    return res.status(400).json({ error: 'Template must contain {{URL}} placeholder' });
  }

  // Embed "marawan" as comment if not already present
  let codeWithMark = code;
  if (!code.toLowerCase().includes('marawan')) {
    codeWithMark = `${MARAWAN_MARK}\n${code}`;
  }

  // Try paste services
  let uploaded = await uploadPasteRs(codeWithMark);
  if (!uploaded) uploaded = await uploadDpaste(codeWithMark);

  if (uploaded) {
    const loadstring = template.replace(/\{\{URL\}\}/g, uploaded.url);
    return res.status(200).json({
      loadstring,
      method: 'url',
      service: uploaded.service,
      url: uploaded.url,
      note: `✅ Hosted on ${uploaded.service} — contains 'marawan'`,
    });
  }

  // Fallback: Base64 data URL
  const b64 = Buffer.from(codeWithMark, 'utf-8').toString('base64');
  const dataUrl = `data:text/plain;base64,${b64}`;
  const loadstring = template.replace(/\{\{URL\}\}/g, dataUrl);
  return res.status(200).json({
    loadstring,
    method: 'base64',
    note: "⚠️ Paste servers unreachable — using Base64 (contains 'marawan')",
  });
};
