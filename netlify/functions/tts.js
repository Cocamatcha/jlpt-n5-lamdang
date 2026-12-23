exports.handler = async function (event) {
  const params = event.queryStringParameters || {};
  const rawText = (params.text || '').trim();
  const rawLang = (params.lang || 'ja').trim().toLowerCase();
  const allowedLangs = { ja: 'ja', 'ja-jp': 'ja', vi: 'vi', 'vi-vn': 'vi', en: 'en', 'en-us': 'en' };
  const lang = allowedLangs[rawLang] || 'ja';

  if (!rawText) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Missing text parameter' }),
    };
  }

  const text = rawText.slice(0, 200);
  const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(text)}`;

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Referer: 'https://translate.google.com/',
      },
    });

    if (!res.ok) {
      return {
        statusCode: 502,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: `Upstream TTS failed (${res.status})` }),
      };
    }

    const arrayBuf = await res.arrayBuffer();
    const base64 = Buffer.from(arrayBuf).toString('base64');

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'public, max-age=604800, immutable',
        'Access-Control-Allow-Origin': '*',
      },
      body: base64,
      isBase64Encoded: true,
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: String(err && err.message ? err.message : err) }),
    };
  }
};
