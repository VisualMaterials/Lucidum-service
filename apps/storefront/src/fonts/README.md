# Fonts

`newsreader-opsz-400-latin.woff2` is Newsreader (Production Type, SIL OFL 1.1, licence in
`Newsreader-OFL.txt`), taken from `@fontsource-variable/newsreader@5.3.1`
(`files/newsreader-latin-opsz-normal.woff2`, 132 KB) and instanced to weight 400 with the optical-size
axis (6–72) kept, so headlines get the display cut automatically. 57 KB. The storefront uses no other
Newsreader weight or style (specs/storefront-finish/README.md §4.1).

To rebuild it (fontTools 4.60.1 with brotli):

    fonttools varLib.instancer newsreader-latin-opsz-normal.woff2 wght=400 -o nr.ttf
    python -c "from fontTools.ttLib import TTFont; f=TTFont('nr.ttf'); f.flavor='woff2'; f.save('newsreader-opsz-400-latin.woff2')"
