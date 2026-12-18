"""Small, bounded searches for public code examples via Sourcegraph."""
from __future__ import annotations

import json
import re
import urllib.error
import urllib.parse
import urllib.request

ENDPOINT = "https://sourcegraph.com/.api/search/stream"


def _search_one(snippet: str, owner: str, repo: str) -> list[dict]:
    # Search for a small set of distinctive identifiers, not an exact copied line.
    stop = {"return", "const", "await", "async", "function", "class", "self", "this", "true", "false", "null", "none", "string", "value", "data", "item", "result", "error", "response", "request", "args", "kwargs", "import", "from", "public", "private", "static"}
    terms = []
    for term in re.findall(r"[A-Za-z_$][A-Za-z0-9_$]{3,}", snippet):
        lowered = term.lower()
        if lowered not in stop and lowered not in terms:
            terms.append(lowered)
        if len(terms) == 6:
            break
    if len(terms) < 3:
        return []
    query = f'{" ".join(terms)} count:5 fork:no archived:no -repo:^github\\.com/{re.escape(owner)}/{re.escape(repo)}$'
    url = ENDPOINT + "?" + urllib.parse.urlencode({"q": query, "v": "V3", "display": "5", "max-line-len": "240"})
    request = urllib.request.Request(url, headers={"Accept": "text/event-stream", "User-Agent": "RepoRadar/1.0"})
    with urllib.request.urlopen(request, timeout=18) as response:
        raw = response.read(2_000_000).decode("utf-8", "replace")
    matches = []
    for event in re.split(r"\r?\n\r?\n", raw):
        event_name = ""
        data = []
        for row in event.splitlines():
            if row.startswith("event:"):
                event_name = row[6:].strip()
            elif row.startswith("data:"):
                data.append(row[5:].strip())
        if event_name != "matches" or not data:
            continue
        try:
            payload = json.loads("\n".join(data))
        except json.JSONDecodeError:
            continue
        for hit in payload if isinstance(payload, list) else []:
            if hit.get("type") != "content":
                continue
            lines = hit.get("lineMatches") or []
            repo_name = str(hit.get("repository", ""))
            path = str(hit.get("path", ""))
            for line_match in lines[:2]:
                line_number = int(line_match.get("lineNumber", 0)) + 1
                commit = str(hit.get("commit", ""))
                if repo_name.startswith("github.com/") and commit:
                    link = f"https://{repo_name}/blob/{commit}/{urllib.parse.quote(path, safe='/')}#L{line_number}"
                else:
                    link = f"https://{repo_name}/{urllib.parse.quote(path, safe='/')}"
                matches.append({"repository": repo_name, "path": path, "line": line_number,
                                "snippet": str(line_match.get("line", ""))[:240], "url": link,
                                "stars": hit.get("repoStars"), "language": hit.get("language")})
    return matches


def compare_public_examples(snippets: list[dict], owner: str, repo: str, progress=None) -> dict:
    """Return a maximum of three external searches and six public matches."""
    searches = []
    seen_queries = set()
    for item in snippets:
        text = " ".join(str(item.get("text", "")).split())
        # Short phrases and mostly punctuation are too generic for a useful comparison.
        words = re.findall(r"[A-Za-z_$][A-Za-z0-9_$]{2,}", text)
        if len(text) < 48 or len(set(words)) < 5 or text in seen_queries:
            continue
        seen_queries.add(text)
        searches.append(item)
        if len(searches) == 3:
            break
    results = []
    errors = []
    for index, item in enumerate(searches, 1):
        if progress:
            progress(status=f"Comparing code with public examples · query {index}/{len(searches)}", phase="compare", current=index - 1, total=len(searches))
        try:
            for hit in _search_one(str(item["text"]), owner, repo):
                hit["local_path"] = item.get("path")
                hit["local_line"] = item.get("line")
                hit["query_excerpt"] = str(item["text"])[:180]
                results.append(hit)
                if len(results) >= 6:
                    break
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
            errors.append(str(getattr(exc, "reason", exc))[:180])
        if len(results) >= 6:
            break
    return {"provider": "Sourcegraph public index", "queries": len(searches), "matches": results,
            "status": "complete" if searches and not errors else ("partial" if results else "unavailable"),
            "note": "Search uses short code excerpts only. Results share distinctive code identifiers from an index of public code; the local AI compares their implementation context. Matches are not proof of copying or endorsement." if results else "No useful public matches were returned; the index may not cover the repository or the search service may be unavailable.",
            "errors": errors[:2]}
