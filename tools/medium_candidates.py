"""List public-domain works in one medium by one artist across open museum APIs (metadata only: no images are fetched).
A generalised copy of tools/pastel_candidates.py (which stays as it was used for the Degas corpus).

  python3 tools/medium_candidates.py "Winslow Homer" Homer watercolor > corpus/candidates-homer.txt

Sources: the Met (Open Access API: isPublicDomain), the Art Institute of Chicago (is_public_domain), Cleveland
(cc0). Kept: the artist named without qualification ("attributed to", "workshop of", "after" ... are refused,
as in hands/tools/build_corpus.py), and the medium word in the medium. Writes the records as JSON to
corpus/candidates-<surname>-<medium>.json and prints one line per sheet.
"""
import json, os, re, subprocess, sys, time, urllib.parse

Q = re.compile(r"\b(attributed|workshop|school|circle|follower|after|imitator|copy|style|possibly|formerly)\b", re.I)
UA = "materials-bench/0.1 (research; local)"


def get(u, h=()):
    a = ["curl", "-s", "-m", "120", "-A", UA]
    for x in h:
        a += ["-H", x]
    for k in range(3):
        try:
            return json.loads(subprocess.run(a + [u], capture_output=True, text=True).stdout)
        except Exception:
            time.sleep(3 * (k + 1))
    return {}


def main():
    full, surname, word = sys.argv[1], sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 else "pastel").lower()
    out = []
    # the Met retired v1/search (Oct 2026): v1.1/search, by artist, paginated
    ids = []
    for page in range(1, 11):
        r = get("https://collectionapi.metmuseum.org/public/collection/v1.1/search?" + urllib.parse.urlencode({"q": full, "artistOrCulture": "true", "hasImages": "true", "limit": 100, "page": page}))
        got = r.get("objectIDs") or []
        ids += got
        if len(got) < 100: break
    for i in ids[:1000]:
        o = get(f"https://collectionapi.metmuseum.org/public/collection/v1/objects/{i}")
        time.sleep(0.15)
        if o.get("isPublicDomain") and not o.get("artistPrefix") and surname in o.get("artistDisplayName", "") and word in o.get("medium", "").lower() and o.get("primaryImage"):
            out.append(dict(src="met", id=i, date=o["objectDate"], title=o["title"], medium=o["medium"], classification=o.get("classification"), page=o.get("objectURL"), image=o.get("primaryImage"), dims=o.get("dimensions")))
    d = get("https://api.artic.edu/api/v1/artworks/search?" + urllib.parse.urlencode({"q": f"{full} {word}", "limit": 100, "fields": "id,title,artist_display,date_display,medium_display,is_public_domain,image_id"}), ("AIC-User-Agent: materials-bench (research; local)",)).get("data", [])
    for o in d:
        who = (o["artist_display"] or "").split("\n")[0]
        if surname in who and not Q.search(who) and o["is_public_domain"] and o["image_id"] and word in (o["medium_display"] or "").lower():
            out.append(dict(src="aic", id=o["id"], date=o["date_display"], title=o["title"], medium=o["medium_display"], page=f"https://www.artic.edu/artworks/{o['id']}"))
    d = get("https://openaccess-api.clevelandart.org/api/artworks/?" + urllib.parse.urlencode({"q": f"{full} {word}", "limit": 100, "cc0": 1, "has_image": 1})).get("data", [])
    for o in d:
        if any(surname in c.get("description", "") and not Q.search(c.get("description", "")) for c in o.get("creators", [])) and word in (o.get("technique") or "").lower():
            out.append(dict(src="cma", id=o["id"], date=o.get("creation_date"), title=o["title"], medium=o.get("technique"), page=o.get("url")))
    seen, uniq = set(), []
    for o in out:
        if (o["src"], o["id"]) not in seen:
            seen.add((o["src"], o["id"])); uniq.append(o)
    for o in uniq:
        print(f"{o['src']:4} {str(o['id']):9} {str(o['date'])[:12]:12} | {o['title'][:48]:48} | {o['medium'][:70]}")
    os.makedirs("corpus", exist_ok=True)
    json.dump(uniq, open(f"corpus/candidates-{surname.lower()}-{word}.json", "w"), indent=1, ensure_ascii=False)


if __name__ == "__main__":
    main()
