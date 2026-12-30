const SOURCES = {
  FED: "https://www.federalreserve.gov/feeds/press_all.xml",
  SEC: "https://www.sec.gov/news/pressreleases.rss"
};

const KEYWORDS = /bitcoin|crypto|digital asset|interest rate|inflation|monetary policy|fomc|federal funds|etf/i;

function field(xml, name) {
  const match = xml.match(
    new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`, "i")
  );
  return (match?.[1] || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function analyze(text) {
  const up = /rate cuts?|easing|bitcoin etf approval|strategic bitcoin reserve/i.test(text);
  const down = /rate hikes?|tightening|bitcoin ban|crypto ban/i.test(text);

  if (up && !down)
    return "🟢 Olası yükseliş\nGerekçe: Destekleyici politika veya likidite beklentisi.";

  if (down && !up)
    return "🔴 Olası düşüş\nGerekçe: Sıkılaşma veya düzenleyici risk.";

  return "🟡 Yön belirsiz\nGerekçe: Haber ayrıntıları değerlendirilmeli.";
}

async function send(env, message) {
  const response = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: message.slice(0, 4000),
        disable_web_page_preview: true
      })
    }
  );

  if (!response.ok)
    throw new Error("Telegram HTTP " + response.status);
}

async function scan(env) {
  for (const [source, url] of Object.entries(SOURCES)) {
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "BitcoinNewsRadar/1.0"
        }
      });

      if (!response.ok)
        throw new Error("HTTP " + response.status);

      const xml = await response.text();
      const items = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];

      if (!items.length)
        throw new Error("RSS items unavailable");

      const stateKey = "seen:" + source;
      const previous = await env.RADAR.get(stateKey, "json");
      const seen = new Set(previous || []);

      for (const item of items.reverse()) {
        const title = field(item, "title");
        const link = field(item, "link");
        const date = field(item, "pubDate");
        const description = field(item, "description");
        const key = field(item, "guid") || link;

        if (!key || seen.has(key)) continue;

        const text = title + " " + description;

        if (previous !== null && KEYWORDS.test(text)) {
          await send(env,
            "🚨 BITCOIN HABER RADARI\n\n" +
            analyze(text) + "\n\n" +
            "Kaynak: " + source + "\n" +
            "Haber: " + title + "\n" +
            "Yayın: " + date + "\n\n" +
            link + "\n\n" +
            "Belirsizlik: Anahtar kelime temelli ön değerlendirme. Kesin işlem sinyali değildir."
          );
        }

        seen.add(key);
      }

      await env.RADAR.put(
        stateKey,
        JSON.stringify([...seen].slice(-1000))
      );

    } catch (error) {
      console.error(source, error.message);
    }
  }
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(scan(env));
  },

  async fetch() {
    return new Response("Bitcoin Haber Radari");
  }
};
