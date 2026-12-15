#!/usr/bin/env bash
# Rebuilds the Arabic font subsets in assets/fonts.
#
# The full Noto Naskh Arabic files are ~180 KB each and carry far more than an
# invoice needs. The subset keeps the Arabic blocks, their presentation forms
# (the shapes the PDF renderer joins letters into) and basic punctuation, which
# is about 70 KB per weight.
#
# Requires python3 with fonttools (`pip install fonttools`) and the two source
# fonts from the Noto repository:
#
#   curl -sSLO https://raw.githubusercontent.com/googlefonts/noto-fonts/main/hinted/ttf/NotoNaskhArabic/NotoNaskhArabic-Regular.ttf
#   curl -sSLO https://raw.githubusercontent.com/googlefonts/noto-fonts/main/hinted/ttf/NotoNaskhArabic/NotoNaskhArabic-Bold.ttf
#
# Usage: scripts/subset-fonts.sh [directory-with-source-fonts]
set -euo pipefail

SOURCE_DIR="${1:-/tmp/fonts}"
TARGET_DIR="$(cd "$(dirname "$0")/.." && pwd)/assets/fonts"

RANGES="U+0020-007E,U+00A0-00FF,U+0600-06FF,U+0750-077F,U+08A0-08FF,U+200C-200F,U+2010-2027,U+2030,U+2044,U+20AA-20CF,U+FB50-FDFF,U+FE70-FEFF"

mkdir -p "$TARGET_DIR"

for weight in Regular Bold; do
  python3 -m fontTools.subset "$SOURCE_DIR/NotoNaskhArabic-$weight.ttf" \
    --output-file="$TARGET_DIR/NotoNaskhArabic-$weight.ttf" \
    --unicodes="$RANGES" \
    --no-hinting \
    --name-IDs='*' \
    --drop-tables+=DSIG \
    --layout-features=''
  echo "wrote $TARGET_DIR/NotoNaskhArabic-$weight.ttf"
done

echo "Keep assets/fonts/OFL.txt with the fonts: they are SIL Open Font License 1.1."
