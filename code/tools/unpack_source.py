#!/usr/bin/env python3
"""Unpack CyberSkate-full-source.txt (PDF text extraction) into a source tree.

Format of the source document:
  * header block, then a "Contents" line followed by the 231 relative paths
  * then, for every file: a line that is exactly the relative path, a blank
    line, and the file body. The PDF extraction collapsed each file's newlines
    into runs of spaces, and wraps long text at ~3000 chars (wraps fall on
    whitespace), so bodies are re-joined with a single space.

Reconstruction:
  * C/C++: preprocessor directives and // comments are put back on their own
    lines (the only whitespace-significant constructs), then clang-format
    (if installed) restores readable layout.
  * TS/TSX: left as one logical stream; run prettier afterwards (see README).
  * Makefile / CMakeLists.txt / .txt: lines restored heuristically on 3+ space
    runs; the build files are hand-maintained afterwards.

Safety: by default existing files in the output directory are NEVER
overwritten (teammates may have edited them). Use --force to overwrite, or
--only PATH to (re)emit specific files.
"""
import argparse, os, re, subprocess, shutil, sys

def parse(src_path):
    lines = open(src_path, encoding="utf-8").read().split("\n")
    i = lines.index("Contents") + 1
    names = []
    while i < len(lines):
        l = lines[i].strip(); i += 1
        if not l:
            continue
        if l in names:          # first body header == first contents entry repeated
            i -= 1
            break
        names.append(l)
    nameset = set(names)
    files, cur, buf = {}, None, []
    for l in lines[i:]:
        s = l.strip()
        if s in nameset and s not in files and s != cur:
            if cur is not None:
                files[cur] = buf
            cur, buf = s, []
        elif cur is not None:
            if s:
                buf.append(l.rstrip())
    if cur is not None:
        files[cur] = buf
    return names, files

DIRECTIVE = re.compile(
    r'(#\s*include\s*(?:<[^>]+>|"[^"]+")'
    r'|#\s*pragma\s+once'
    r'|#\s*(?:ifdef|ifndef|undef)\s+\w+'
    r'|#\s*(?:else|endif))')

def cpp(body):
    text = " ".join(x.strip() for x in body)
    # Smart quotes / PDF artifacts
    text = (text.replace("\u201c", '"').replace("\u201d", '"')
                .replace("\u2018", "'").replace("\u2019", "'")
                .replace("\u2013", "-").replace("\u00a0", " "))
    # // comments: terminate at the next 3+ space run (collapsed newline)
    text = re.sub(r'(//[^\n]*?)(?=\s{3,}|$)', lambda m: "\n" + m.group(1) + "\n", text)
    text = DIRECTIVE.sub(lambda m: "\n" + m.group(1) + "\n", text)
    out = "\n".join(l.strip() for l in text.split("\n"))
    out = re.sub(r"\n{2,}", "\n", out).strip() + "\n"
    return out

def lines_on_runs(body):
    text = " ".join(x.strip() for x in body)
    return "\n".join(p.rstrip() for p in re.split(r" {3,}", text)).strip() + "\n"

def stream(body):
    text = " ".join(x.strip() for x in body)
    text = (text.replace("\u201c", '"').replace("\u201d", '"'))
    return text.strip() + "\n"

def render(name, body):
    ext = os.path.splitext(name)[1]
    if ext in (".h", ".hpp", ".cpp", ".cc"):
        return cpp(body)
    if ext == ".tsx":
        # JSX: whitespace runs that were newlines must not become text nodes ({" "}).
        text = re.sub(r" {2,}", "\n", stream(body))
        text = re.sub(r'className="([^"]*)"', lambda m: 'className="' + " ".join(m.group(1).split()) + '"', text)
        return text
    if ext in (".ts", ".js"):
        return stream(body)
    return lines_on_runs(body)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="/workspace/CyberSkate/CyberSkate-full-source.txt")
    ap.add_argument("--out", default="/workspace/CyberSkate/code")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--no-format", action="store_true")
    a = ap.parse_args()
    names, files = parse(a.src)
    missing = [n for n in names if n not in files]
    print(f"contents: {len(names)} files, bodies found: {len(files)}, missing: {missing}")
    style = "{BasedOnStyle: LLVM, IndentWidth: 4, BreakBeforeBraces: Allman, ColumnLimit: 110, SortIncludes: Never, AllowShortFunctionsOnASingleLine: Empty, NamespaceIndentation: None, PointerAlignment: Left, SeparateDefinitionBlocks: Always}"
    cf = None if a.no_format else shutil.which("clang-format")
    written = skipped = 0
    for n in names:
        if a.only and n not in a.only:
            continue
        dst = os.path.join(a.out, n)
        if os.path.exists(dst) and not a.force:
            skipped += 1
            continue
        os.makedirs(os.path.dirname(dst) or a.out, exist_ok=True)
        data = render(n, files.get(n, []))
        if cf and n.endswith((".h", ".cpp")):
            r = subprocess.run([cf, f"--style={style}", f"--assume-filename={n}"], input=data,
                               capture_output=True, text=True)
            if r.returncode == 0:
                data = r.stdout
        open(dst, "w", encoding="utf-8").write(data)
        written += 1
    print(f"written: {written}, skipped (already present): {skipped}")

if __name__ == "__main__":
    main()
