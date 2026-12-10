"""상세페이지 주소 → 본문 텍스트 (마케팅 리포트 입력 보강).

안전 규칙: http(s)만 · 타임아웃 10초 · 사설/루프백/링크로컬/예약 IP 차단(리다이렉트마다 재검사) ·
본문 2만 자 절단 · 응답 2MB까지만 읽음.
"""

import html
import ipaddress
import logging
import re
import socket
from urllib.parse import urljoin, urlparse

import httpx

logger = logging.getLogger(__name__)

TIMEOUT_SEC = 10.0
MAX_CHARS = 20_000
MAX_BYTES = 2 * 1024 * 1024
MAX_REDIRECTS = 3
_UA = "Mozilla/5.0 (compatible; EziToonBot/1.0; +https://ssagda.com/WEBTOON)"


class UrlFetchError(ValueError):
    """사장님에게 보여줄 수 있는 메시지."""


def _check_host(url: str) -> None:
    p = urlparse(url)
    if p.scheme not in ("http", "https"):
        raise UrlFetchError("http 또는 https 주소만 읽을 수 있어요")
    host = p.hostname
    if not host:
        raise UrlFetchError("주소를 확인해 주세요")
    if host.lower() in ("localhost",) or host.lower().endswith(".localhost") or host.lower().endswith(".local"):
        raise UrlFetchError("이 주소는 읽을 수 없어요")
    try:
        infos = socket.getaddrinfo(host, p.port or (443 if p.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise UrlFetchError("주소를 찾을 수 없어요")
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved
                or ip.is_multicast or ip.is_unspecified
                or (ip.version == 6 and ip.ipv4_mapped and not ip.ipv4_mapped.is_global)):
            raise UrlFetchError("이 주소는 읽을 수 없어요")


def html_to_text(raw: str) -> str:
    s = re.sub(r"(?is)<(script|style|noscript|svg|template)[^>]*>.*?</\1>", " ", raw)
    s = re.sub(r"(?is)<!--.*?-->", " ", s)
    # 제목·메타 설명은 앞에 남김
    title = re.search(r"(?is)<title[^>]*>(.*?)</title>", s)
    meta = re.findall(r'(?is)<meta[^>]+(?:name|property)=["\'](?:description|og:description|og:title)["\'][^>]*content=["\']([^"\']*)', s)
    s = re.sub(r"(?i)<br\s*/?>|</(p|div|li|h[1-6]|tr|section)>", "\n", s)
    s = re.sub(r"(?s)<[^>]+>", " ", s)
    s = html.unescape(s)
    s = re.sub(r"[ \t\r\f\v]+", " ", s)
    s = re.sub(r"\n\s*\n+", "\n", s).strip()
    head = []
    if title:
        head.append(html.unescape(title.group(1)).strip())
    head.extend(html.unescape(m).strip() for m in meta if m.strip())
    return ("\n".join(head) + "\n" + s).strip()


def fetch_page_text(url: str) -> dict:
    """{url(최종), text(≤2만 자), truncated}. 실패 시 UrlFetchError."""
    url = (url or "").strip()
    current = url
    with httpx.Client(timeout=TIMEOUT_SEC, follow_redirects=False,
                      headers={"User-Agent": _UA, "Accept": "text/html,*/*;q=0.5"}) as client:
        for _ in range(MAX_REDIRECTS + 1):
            _check_host(current)
            try:
                with client.stream("GET", current) as resp:
                    if resp.is_redirect:
                        loc = resp.headers.get("location")
                        if not loc:
                            raise UrlFetchError("페이지를 읽지 못했어요")
                        current = urljoin(current, loc)
                        continue
                    if resp.status_code >= 400:
                        raise UrlFetchError(f"페이지를 열 수 없어요 ({resp.status_code})")
                    ctype = resp.headers.get("content-type", "")
                    if "html" not in ctype and "text" not in ctype:
                        raise UrlFetchError("웹페이지 주소만 읽을 수 있어요")
                    buf = bytearray()
                    for chunk in resp.iter_bytes():
                        buf.extend(chunk)
                        if len(buf) >= MAX_BYTES:
                            break
                    enc = resp.encoding or "utf-8"
            except httpx.TimeoutException:
                raise UrlFetchError("페이지가 10초 안에 열리지 않았어요")
            except httpx.HTTPError as e:
                logger.info("url fetch error %s: %s", current, e)
                raise UrlFetchError("페이지를 읽지 못했어요")
            try:
                raw = bytes(buf).decode(enc, errors="replace")
            except LookupError:
                raw = bytes(buf).decode("utf-8", errors="replace")
            text = html_to_text(raw)
            truncated = len(text) > MAX_CHARS
            return {"url": current, "text": text[:MAX_CHARS], "truncated": truncated}
    raise UrlFetchError("주소가 너무 여러 번 넘어가요")
