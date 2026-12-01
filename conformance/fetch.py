"""Downloads GİB's official e-Fatura package (Schematron) and UBL-TR 1.2.1 package (XSD) into conformance/gib.

The files are GİB's and are not redistributed in this repository. Hashes pin the exact release the
tests were written against; when GİB publishes a new package, update the URL and hash together.
"""
import hashlib, io, os, sys, urllib.request, zipfile

PACKAGES = {
    "efatura": ("https://ebelge.gib.gov.tr/dosyalar/kilavuzlar/e-FaturaPaketi%20(29).zip",
                "12901476cd424fd65c779a4fb44cee798f9921ce55b003f8a076c936ddf8b583"),
    "ubltr": ("https://ebelge.gib.gov.tr/dosyalar/kilavuzlar/UBL-TR1.2.1_Paketi.zip",
              "cb583941b8a8a239c59902c6bc455c0f75d48f2bb81d7d3fbe1ae827f981f7db"),
}

def extract(data: bytes, dest: str) -> None:
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for info in z.infolist():
            name = info.filename
            try:  # GİB zips store Turkish names in CP857 without the UTF-8 flag
                name = name.encode("cp437").decode("cp857")
            except UnicodeEncodeError:
                pass
            path = os.path.normpath(os.path.join(dest, name))
            if not path.startswith(os.path.abspath(dest)):
                raise SystemExit(f"unsafe path in zip: {name}")
            if name.endswith("/"):
                os.makedirs(path, exist_ok=True)
                continue
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "wb") as f:
                f.write(z.read(info))

def main() -> None:
    root = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "gib"))
    for key, (url, sha) in PACKAGES.items():
        data = urllib.request.urlopen(url, timeout=120).read()
        got = hashlib.sha256(data).hexdigest()
        if got != sha:
            raise SystemExit(f"{key}: sha256 {got} != pinned {sha}. GİB may have published a new package.")
        extract(data, os.path.join(root, key))
        print(f"{key}: ok")

if __name__ == "__main__":
    main()
