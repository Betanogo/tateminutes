#!/bin/sh
cd "$(dirname "$0")" && cat src/a_head.html src/b_body.html src/c_core.js src/d_engine.js src/e_ui.js > index.html && echo "index.html $(wc -c < index.html) bytes"
