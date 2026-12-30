
import os
import time
import json
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET
from pathlib import Path

TOKEN = os.environ["TELEGRAM_BOT_TOKEN"]
CHAT_ID = os.environ["TELEGRAM_CHAT_ID"]

SOURCES = {
    "FED": "https://www.federalreserve.gov/feeds/press_all.xml",
    "SEC": "https://www.sec.gov/news/pressreleases.rss",
}

POSITIVE = [
    "rate cut", "rate cuts", "easing",
    "bitcoin etf approval", "strategic bitcoin reserve"
]

NEGATIVE = [
    "rate hike", "rate hikes", "tightening",
    "bitcoin ban", "crypto ban"
]

KEYWORDS = [
    "bitcoin", "crypto", "digital asset",
    "interest rate", "inflation", "monetary policy",
    "fomc", "federal funds", "etf"
]

STATE = Path("seen.json")
seen = set(json.loads(STATE.read_text())) if STATE.exists() else set()


def fetch(url):
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "BitcoinNewsRadar/1.0"}
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        return response.read()


def send(message):
    data = urllib.parse.urlencode({
        "chat_id": CHAT_ID,
        "text": message
    }).encode()

    url = f"https://api.telegram.org/bot{TOKEN}/sendMessage"

    with urllib.request.urlopen(url, data=data, timeout=20) as response:
        response.read()


def analyze(text):
    text = text.lower()

    up = any(word in text for word in POSITIVE)
    down = any(word in text for word in NEGATIVE)

    if up and not down:
        return "🟢 Olası yükseliş etkisi"
    if down and not up:
        return "🔴 Olası düşüş etkisi"

    return "🟡 Etki belirsiz"


def scan():
    first_run = not STATE.exists()

    for source, url in SOURCES.items():
        try:
            root = ET.fromstring(fetch(url))

            for item in root.findall(".//item"):
                title = item.findtext("title", "")
                link = item.findtext("link", "")
                date = item.findtext("pubDate", "")
                description = item.findtext("description", "")
                key = item.findtext("guid") or link

                if not key or key in seen:
                    continue

                text = title + " " + description

                if not first_run and any(
                    word in text.lower() for word in KEYWORDS
                ):
                    direction = analyze(text)

                    send(
                        "🚨 BITCOIN HABER RADARI\n\n"
                        f"{direction}\n"
                        f"Kaynak: {source}\n"
                        f"Haber: {title}\n"
                        f"Yayın: {date}\n\n"
                        f"{link}\n\n"
                        "Ön değerlendirme; kesin işlem sinyali değildir."
                    )

                seen.add(key)

        except Exception as error:
            print(source, type(error).__name__, flush=True)

    STATE.write_text(json.dumps(sorted(seen)))


while True:
    scan()
    time.sleep(30)
