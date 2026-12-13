#!/bin/sh
# Stamp the script tags with a hash of the game files so browsers never mix an old engine.js with a new index.html.
cd "$(dirname "$0")"
v=$(cat art.js content.js engine.js | md5sum | cut -c1-8)
sed -i -E "s#src=\"(art|content|engine)\.js(\?v=[a-z0-9]*)?\"#src=\"\1.js?v=$v\"#g" index.html
echo "stamped $v"
